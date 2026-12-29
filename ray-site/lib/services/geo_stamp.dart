import 'dart:io';
import 'dart:isolate';
import 'dart:math' show max;
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart' show visibleForTesting;
import 'package:flutter/painting.dart';
import 'package:flutter/services.dart' show rootBundle;
import 'package:image/image.dart' as img;
import 'package:intl/intl.dart' show DateFormat;
import 'package:path_provider/path_provider.dart';

import '../config/theme.dart';
import '../models/attendance_record.dart';

enum StampKind { checkIn, checkOut, sitePhoto, siteReport, safety }

/// What gets burned into the photo (under the brand logo) and sent as the WhatsApp caption. WhatsApp strips EXIF,
/// so the geotag has to live in the pixels to survive sharing. Stamp text stays in English (and
/// English dates) so the evidence reads the same for everyone in the group, whatever the app language.
class GeoStampDetails {
  final StampKind kind;
  final String personName;

  /// When the photo was taken (or the attendance mark the server recorded).
  final DateTime at;

  /// Where the photo was taken; null when no GPS fix could be had, which the stamp says.
  final AttendanceLocation? location;

  /// Recorded without network: [at] is the phone's clock and the server has not confirmed it yet.
  final bool offline;

  /// Extra lines on the stamp itself under the time, e.g. when a reported incident happened.
  final List<String> extraStampLines;

  /// Extra caption lines after the header, e.g. a site report summary.
  final List<String> extraCaption;

  const GeoStampDetails({
    required this.kind,
    required this.personName,
    required this.at,
    required this.location,
    this.offline = false,
    this.extraStampLines = const [],
    this.extraCaption = const [],
  });

  static const locationUnavailable = 'LOCATION UNAVAILABLE';

  String get label => switch (kind) {
        StampKind.checkIn => 'CHECK IN',
        StampKind.checkOut => 'CHECK OUT',
        StampKind.sitePhoto => 'SITE PHOTO',
        StampKind.siteReport => 'SITE REPORT',
        StampKind.safety => 'SAFETY REPORT',
      };

  String get title => '$label  |  $personName';

  String get timestamp => formatStampTime(at);

  /// `Sun, 6 Dec 2026  09:04:12  GMT+05:30`, always in English.
  static String formatStampTime(DateTime value) =>
      '${DateFormat('EEE, d MMM yyyy  HH:mm:ss', 'en_US').format(value)}  ${_gmtOffset(value.timeZoneOffset)}';

  String get coordinates {
    final where = location;
    if (where == null) return locationUnavailable;
    final accuracy = where.accuracyLabel;
    return accuracy.isEmpty ? where.coordinates : '${where.coordinates}  ($accuracy)';
  }

  List<String> get stampLines => [
        timestamp,
        ...extraStampLines,
        coordinates,
        if (location?.address != null) location!.address!,
        if (location?.isMocked ?? false) 'MOCK LOCATION REPORTED BY DEVICE',
        if (offline) 'RECORDED OFFLINE - SYNC PENDING',
        'RayERP  |  Ray Site',
      ];

  String get shareCaption => [
        '*$label*  |  $personName',
        timestamp,
        ...extraStampLines,
        if (offline) 'Recorded offline - will sync when back online',
        ...extraCaption,
        if (location?.address != null) location!.address!,
        if (location == null) 'Location unavailable' else coordinates,
        if (location?.isMocked ?? false) 'Mock location reported by device',
        ?location?.mapsUrl,
      ].join('\n');

  String get _fileStem => 'ray-site_${kind.name}_${DateFormat('yyyyMMdd_HHmmss', 'en_US').format(at)}';

  /// The full-size PNG shared from the phone.
  String get fileName => '$_fileStem.png';

  /// The smaller JPEG sent to the ERP.
  String get uploadFileName => '$_fileStem.jpg';

  static String _gmtOffset(Duration offset) {
    final sign = offset.isNegative ? '-' : '+';
    final abs = offset.abs();
    final hours = abs.inHours.toString().padLeft(2, '0');
    final minutes = (abs.inMinutes % 60).toString().padLeft(2, '0');
    return 'GMT$sign$hours:$minutes';
  }
}

class GeoStamp {
  /// Long side of the copy uploaded to the ERP.
  static const int uploadMaxDimension = 1024;

  /// JPEG quality of the uploaded copy: a 1024 px stamped photo comes out around 150-400 KB.
  static const int jpegQuality = 80;

  /// Brand watermark drawn top-left on every stamped photo.
  static const logoAsset = 'assets/brand/ray_logo.png';

  /// Logo width and its margin from the top-left corner, as fractions of the photo's width.
  static const double logoWidthFraction = 0.22;
  static const double logoMarginFraction = 0.03;

  static Future<ui.Image>? _logo;

  /// The decoded logo, loaded once and kept for the life of the app.
  static Future<ui.Image> _loadLogo() => _logo ??= () async {
        final data = await rootBundle.load(logoAsset);
        final buffer = await ui.ImmutableBuffer.fromUint8List(data.buffer.asUint8List(data.offsetInBytes, data.lengthInBytes));
        final descriptor = await ui.ImageDescriptor.encoded(buffer);
        final codec = await descriptor.instantiateCodec();
        final image = (await codec.getNextFrame()).image;
        codec.dispose();
        descriptor.dispose();
        buffer.dispose();
        return image;
      }()
          .catchError((Object error) {
        _logo = null;
        throw error;
      });

  /// Draws a caption band over the bottom of [photo] and writes the result to the app's temp
  /// directory, for the user's own share action. Removed when the user signs out.
  static Future<File> renderToFile(Uint8List photo, GeoStampDetails details) async {
    final png = await render(photo, details);
    final directory = await getTemporaryDirectory();
    final file = File('${directory.path}/${details.fileName}');
    await file.writeAsBytes(png, flush: true);
    return file;
  }

  /// The stamped photo as PNG bytes, scaled down so its long side is at most [maxDimension].
  static Future<Uint8List> render(Uint8List photo, GeoStampDetails details, {int? maxDimension}) async {
    final stamped = await _stamp(photo, details, maxDimension: maxDimension);
    try {
      final png = await stamped.toByteData(format: ui.ImageByteFormat.png);
      if (png == null) throw StateError('Could not encode the stamped photo.');
      return png.buffer.asUint8List();
    } finally {
      stamped.dispose();
    }
  }

  /// The stamped copy for upload: JPEG at [jpegQuality], long side [uploadMaxDimension]. Encoded
  /// off the UI thread.
  static Future<Uint8List> renderForUpload(Uint8List photo, GeoStampDetails details) async {
    final stamped = await _stamp(photo, details, maxDimension: uploadMaxDimension);
    final width = stamped.width;
    final height = stamped.height;
    final ByteData? rgba;
    try {
      rgba = await stamped.toByteData(format: ui.ImageByteFormat.rawStraightRgba);
    } finally {
      stamped.dispose();
    }
    if (rgba == null) throw StateError('Could not read the stamped photo.');
    final pixels = rgba.buffer.asUint8List(rgba.offsetInBytes, rgba.lengthInBytes);
    return Isolate.run(() => encodeJpeg(pixels, width, height));
  }

  /// JPEG bytes of straight (non-premultiplied) RGBA [pixels].
  @visibleForTesting
  static Uint8List encodeJpeg(Uint8List pixels, int width, int height, {int quality = jpegQuality}) {
    final image = img.Image.fromBytes(
      width: width,
      height: height,
      bytes: pixels.buffer,
      bytesOffset: pixels.offsetInBytes,
      numChannels: 4,
      order: img.ChannelOrder.rgba,
    );
    return img.encodeJpg(image, quality: quality, chroma: img.JpegChroma.yuv420);
  }

  /// The logo near the top-left corner on a rounded, 75% opaque white backing, so it reads on dark
  /// and bright photos alike. Shrunk if needed so it never reaches the caption band at [bottomLimit].
  static void _drawLogo(Canvas canvas, ui.Image logo, {required double width, required double bottomLimit}) {
    final margin = width * logoMarginFraction;
    var logoWidth = width * logoWidthFraction;
    var padding = logoWidth * 0.07;
    final aspect = logo.height / logo.width;
    final room = bottomLimit - margin * 2;
    final needed = logoWidth * aspect + padding * 2;
    if (needed > room) {
      if (room <= 0) return;
      final shrink = room / needed;
      logoWidth *= shrink;
      padding *= shrink;
    }
    final logoHeight = logoWidth * aspect;
    final backing = RRect.fromRectAndRadius(
      Rect.fromLTWH(margin, margin, logoWidth + padding * 2, logoHeight + padding * 2),
      Radius.circular(padding * 1.5),
    );
    canvas.drawRRect(backing, Paint()..color = const Color(0xBFFFFFFF));
    canvas.drawImageRect(
      logo,
      Rect.fromLTWH(0, 0, logo.width.toDouble(), logo.height.toDouble()),
      Rect.fromLTWH(margin + padding, margin + padding, logoWidth, logoHeight),
      Paint()..filterQuality = FilterQuality.medium,
    );
  }

  static Future<ui.Image> _stamp(Uint8List photo, GeoStampDetails details, {int? maxDimension}) async {
    final logo = await _loadLogo();
    final buffer = await ui.ImmutableBuffer.fromUint8List(photo);
    final descriptor = await ui.ImageDescriptor.encoded(buffer);
    final longSide = max(descriptor.width, descriptor.height);
    final scale = maxDimension == null || longSide <= maxDimension ? 1.0 : maxDimension / longSide;
    final codec = await descriptor.instantiateCodec(
      targetWidth: (descriptor.width * scale).round(),
      targetHeight: (descriptor.height * scale).round(),
    );
    final image = (await codec.getNextFrame()).image;
    codec.dispose();
    descriptor.dispose();
    buffer.dispose();

    final width = image.width.toDouble();
    final height = image.height.toDouble();
    final unit = width / 40;

    final painter = TextPainter(
      textDirection: TextDirection.ltr,
      text: TextSpan(
        style: TextStyle(color: const Color(0xFFFFFFFF), fontSize: unit * 0.85, height: 1.4),
        children: [
          TextSpan(
            text: '${details.title}\n',
            style: TextStyle(fontSize: unit * 1.05, fontWeight: FontWeight.w700),
          ),
          TextSpan(text: details.stampLines.join('\n')),
        ],
      ),
    )..layout(maxWidth: width - unit * 2.5);

    final bandHeight = painter.height + unit * 2;
    final bandTop = height - bandHeight;

    final recorder = ui.PictureRecorder();
    final canvas = Canvas(recorder)..drawImage(image, Offset.zero, Paint());
    canvas.drawRect(Rect.fromLTWH(0, bandTop, width, bandHeight), Paint()..color = const Color(0xB3000000));
    canvas.drawRect(Rect.fromLTWH(0, bandTop, unit * 0.3, bandHeight), Paint()..color = AppTheme.brand);
    painter.paint(canvas, Offset(unit * 1.25, bandTop + unit));
    _drawLogo(canvas, logo, width: width, bottomLimit: bandTop);

    final picture = recorder.endRecording();
    try {
      return await picture.toImage(image.width, image.height);
    } finally {
      picture.dispose();
      image.dispose();
      painter.dispose();
    }
  }
}
