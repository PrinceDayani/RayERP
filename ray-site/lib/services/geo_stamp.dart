import 'dart:io';
import 'dart:math' show max;
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/painting.dart';
import 'package:intl/intl.dart' show DateFormat;
import 'package:path_provider/path_provider.dart';

import '../config/theme.dart';
import '../models/attendance_record.dart';

enum StampKind { checkIn, checkOut, siteReport, safety }

/// What gets burned into the photo and sent as the WhatsApp caption. WhatsApp strips EXIF,
/// so the geotag has to live in the pixels to survive sharing. Stamp text stays in English so
/// the evidence reads the same for everyone in the group.
class GeoStampDetails {
  final StampKind kind;
  final String personName;
  final DateTime at;
  final AttendanceLocation location;

  /// Recorded without network: [at] is the phone's clock and the server has not confirmed it yet.
  final bool offline;

  /// Extra caption lines after the header, e.g. a site report summary.
  final List<String> extraCaption;

  const GeoStampDetails({
    required this.kind,
    required this.personName,
    required this.at,
    required this.location,
    this.offline = false,
    this.extraCaption = const [],
  });

  String get label => switch (kind) {
        StampKind.checkIn => 'CHECK IN',
        StampKind.checkOut => 'CHECK OUT',
        StampKind.siteReport => 'SITE REPORT',
        StampKind.safety => 'SAFETY REPORT',
      };

  String get title => '$label  |  $personName';

  String get timestamp => '${DateFormat('EEE, d MMM yyyy  HH:mm:ss').format(at)}  ${_gmtOffset(at.timeZoneOffset)}';

  String get coordinates {
    final accuracy = location.accuracyLabel;
    return accuracy.isEmpty ? location.coordinates : '${location.coordinates}  ($accuracy)';
  }

  List<String> get stampLines => [
        timestamp,
        coordinates,
        if (location.address != null) location.address!,
        if (location.isMocked) 'MOCK LOCATION REPORTED BY DEVICE',
        if (offline) 'RECORDED OFFLINE - SYNC PENDING',
        'RayERP  |  Ray Site',
      ];

  String get shareCaption => [
        '*$label*  |  $personName',
        timestamp,
        if (offline) 'Recorded offline - will sync when back online',
        ...extraCaption,
        if (location.address != null) location.address!,
        coordinates,
        if (location.isMocked) 'Mock location reported by device',
        location.mapsUrl,
      ].join('\n');

  String get fileName => 'ray-site_${kind.name}_${DateFormat('yyyyMMdd_HHmmss').format(at)}.png';

  static String _gmtOffset(Duration offset) {
    final sign = offset.isNegative ? '-' : '+';
    final abs = offset.abs();
    final hours = abs.inHours.toString().padLeft(2, '0');
    final minutes = (abs.inMinutes % 60).toString().padLeft(2, '0');
    return 'GMT$sign$hours:$minutes';
  }
}

class GeoStamp {
  /// Long side of the copy uploaded with a check-in/out. At this size even an incompressible PNG
  /// (4 bytes a pixel) stays under the server's 5 MB limit.
  static const int uploadMaxDimension = 1024;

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

    final picture = recorder.endRecording();
    final stamped = await picture.toImage(image.width, image.height);
    final png = await stamped.toByteData(format: ui.ImageByteFormat.png);
    picture.dispose();
    stamped.dispose();
    image.dispose();
    painter.dispose();
    if (png == null) throw StateError('Could not encode the stamped photo.');
    return png.buffer.asUint8List();
  }
}
