import 'dart:io';

import 'package:flutter/material.dart';
import 'package:share_plus/share_plus.dart';

import '../app_scope.dart';
import '../l10n/l10n.dart';
import '../services/geo_stamp.dart';
import '../utils/errors.dart';
import '../widgets/attendance_widgets.dart';

/// Shown after a check-in/out, site report or safety report. Opens the share sheet straight away so
/// the user can pick their site WhatsApp group (apps cannot post into a WhatsApp group directly).
class StampedPhotoScreen extends StatefulWidget {
  const StampedPhotoScreen({
    super.key,
    required this.photo,
    required this.details,
    required this.title,
    this.prompt,
    this.morePhotos = const [],
    this.onAddMore,
  });

  final File photo;
  final GeoStampDetails details;
  final String title;

  /// Text above the share button; defaults to the generic share prompt.
  final String? prompt;

  /// Further stamped photos shared together with [photo].
  final List<File> morePhotos;

  /// When set, an "Add more photos" button calls it.
  final Future<void> Function()? onAddMore;

  @override
  State<StampedPhotoScreen> createState() => _StampedPhotoScreenState();
}

class _StampedPhotoScreenState extends State<StampedPhotoScreen> {
  bool _addingMore = false;

  List<File> get _photos => [widget.photo, ...widget.morePhotos];

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _share());
  }

  Future<void> _share() async {
    final l10n = context.l10n;
    final box = context.findRenderObject() as RenderBox?;
    try {
      await SharePlus.instance.share(
        ShareParams(
          files: [for (final photo in _photos) XFile(photo.path, mimeType: 'image/png')],
          text: widget.details.shareCaption,
          sharePositionOrigin: box == null ? null : box.localToGlobal(Offset.zero) & box.size,
        ),
      );
    } on Exception catch (e) {
      AppScope.showMessage(l10n.couldNotShare(describeError(l10n, e)));
    }
  }

  Future<void> _addMore() async {
    setState(() => _addingMore = true);
    try {
      await widget.onAddMore!();
    } finally {
      if (mounted) setState(() => _addingMore = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final photos = _photos;
    return Scaffold(
      appBar: AppBar(title: Text(widget.title)),
      body: SafeArea(
        child: Column(
          children: [
            Expanded(
              child: PageView(
                children: [
                  for (final photo in photos)
                    InteractiveViewer(child: Center(child: Image.file(photo, fit: BoxFit.contain))),
                ],
              ),
            ),
            if (photos.length > 1)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Text(l10n.photosSwipe(photos.length), style: Theme.of(context).textTheme.bodySmall),
              ),
            Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                children: [
                  Text(widget.prompt ?? l10n.sharePrompt, textAlign: TextAlign.center, style: Theme.of(context).textTheme.bodyMedium),
                  const SizedBox(height: 12),
                  if (widget.onAddMore != null) ...[
                    SizedBox(
                      width: double.infinity,
                      height: 48,
                      child: OutlinedButton.icon(
                        onPressed: _addingMore ? null : _addMore,
                        icon: _addingMore
                            ? const SizedBox.square(dimension: 20, child: CircularProgressIndicator(strokeWidth: 2.5))
                            : const Icon(Icons.add_a_photo_outlined),
                        label: Text(l10n.addMorePhotos),
                      ),
                    ),
                    const SizedBox(height: 8),
                  ],
                  PrimaryButton(icon: Icons.share, label: l10n.shareToWhatsApp, onPressed: _share),
                  const SizedBox(height: 4),
                  TextButton(onPressed: () => Navigator.pop(context), child: Text(l10n.done)),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
