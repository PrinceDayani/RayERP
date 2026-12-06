import 'dart:io';

import 'package:flutter/material.dart';
import 'package:share_plus/share_plus.dart';

import '../app_scope.dart';
import '../l10n/l10n.dart';
import '../services/geo_stamp.dart';
import '../utils/errors.dart';
import '../widgets/attendance_widgets.dart';

/// Shown after a check-in/out or site report. Opens the share sheet straight away so the user can
/// pick their site WhatsApp group (apps cannot post into a WhatsApp group directly).
class StampedPhotoScreen extends StatefulWidget {
  const StampedPhotoScreen({super.key, required this.photo, required this.details, required this.title, this.prompt});

  final File photo;
  final GeoStampDetails details;
  final String title;

  /// Text above the share button; defaults to the "not uploaded anywhere else" prompt.
  final String? prompt;

  @override
  State<StampedPhotoScreen> createState() => _StampedPhotoScreenState();
}

class _StampedPhotoScreenState extends State<StampedPhotoScreen> {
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
          files: [XFile(widget.photo.path, mimeType: 'image/png')],
          text: widget.details.shareCaption,
          sharePositionOrigin: box == null ? null : box.localToGlobal(Offset.zero) & box.size,
        ),
      );
    } on Exception catch (e) {
      AppScope.showMessage(l10n.couldNotShare(describeError(l10n, e)));
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return Scaffold(
      appBar: AppBar(title: Text(widget.title)),
      body: SafeArea(
        child: Column(
          children: [
            Expanded(
              child: InteractiveViewer(child: Center(child: Image.file(widget.photo, fit: BoxFit.contain))),
            ),
            Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                children: [
                  Text(widget.prompt ?? l10n.sharePrompt, textAlign: TextAlign.center, style: Theme.of(context).textTheme.bodyMedium),
                  const SizedBox(height: 12),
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
