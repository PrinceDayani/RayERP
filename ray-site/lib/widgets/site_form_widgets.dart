import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';

import '../config/theme.dart';
import '../l10n/l10n.dart';
import '../services/form_drafts.dart';
import '../services/site_photo_queue.dart';
import '../utils/errors.dart';

/// Colour of a request, incident or report status chip.
Color siteStatusColor(String status) => switch (status) {
      'approved' || 'fulfilled' || 'received' || 'resolved' || 'closed' || 'acknowledged' => AppTheme.present,
      'rejected' => AppTheme.absent,
      'cancelled' || 'draft' => AppTheme.offline,
      _ => AppTheme.pending,
    };

/// The camera, at the size site photos are kept in drafts (stamped copies are made from it).
Future<XFile?> openSiteCamera() => ImagePicker().pickImage(
      source: ImageSource.camera,
      maxWidth: 1600,
      maxHeight: 1600,
      imageQuality: 90,
      requestFullMetadata: false,
    );

/// Thumbnails of a form's photos with their GPS state, and a tile to take another while below [max].
class DraftPhotoStrip extends StatelessWidget {
  const DraftPhotoStrip({
    super.key,
    required this.photos,
    required this.locating,
    required this.max,
    required this.onAdd,
    required this.onRemove,
    this.alreadyAttached = 0,
  });

  final List<DraftPhoto> photos;

  /// Paths of photos whose GPS fix is still being read.
  final Set<String> locating;
  final int max;
  final VoidCallback? onAdd;
  final ValueChanged<DraftPhoto>? onRemove;

  /// Photos the record already has on the server; they count towards [max].
  final int alreadyAttached;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theme = Theme.of(context);
    final muted = theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.onSurfaceVariant);
    final room = max - alreadyAttached - photos.length;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            for (final photo in photos)
              _Thumb(
                photo: photo,
                locating: locating.contains(photo.file.path),
                onRemove: onRemove == null ? null : () => onRemove!(photo),
              ),
            if (room > 0)
              SizedBox.square(
                dimension: 88,
                child: OutlinedButton(
                  onPressed: onAdd,
                  style: OutlinedButton.styleFrom(
                    padding: EdgeInsets.zero,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  ),
                  child: Tooltip(message: l10n.addSitePhoto, child: const Icon(Icons.add_a_photo_outlined)),
                ),
              ),
          ],
        ),
        const SizedBox(height: 6),
        Text(
          [
            if (alreadyAttached > 0) l10n.photosAlreadyAttached(alreadyAttached),
            l10n.photosLimit(max),
          ].join('  |  '),
          style: muted,
        ),
      ],
    );
  }
}

class _Thumb extends StatelessWidget {
  const _Thumb({required this.photo, required this.locating, required this.onRemove});

  final DraftPhoto photo;
  final bool locating;
  final VoidCallback? onRemove;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final Widget badge;
    if (locating) {
      badge = const SizedBox.square(dimension: 14, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white));
    } else if (photo.location == null) {
      badge = Tooltip(message: l10n.photoNoLocation, child: const Icon(Icons.location_off, size: 16, color: Colors.white));
    } else {
      badge = const Icon(Icons.place, size: 16, color: Colors.white);
    }
    return SizedBox.square(
      dimension: 88,
      child: Stack(
        fit: StackFit.expand,
        children: [
          ClipRRect(
            borderRadius: BorderRadius.circular(12),
            child: Image.file(photo.file, fit: BoxFit.cover, cacheWidth: 240),
          ),
          Positioned(
            left: 4,
            bottom: 4,
            child: Container(
              padding: const EdgeInsets.all(3),
              decoration: BoxDecoration(color: const Color(0x99000000), borderRadius: BorderRadius.circular(8)),
              child: badge,
            ),
          ),
          if (onRemove != null)
            Positioned(
              right: 0,
              top: 0,
              child: IconButton(
                tooltip: l10n.remove,
                visualDensity: VisualDensity.compact,
                style: IconButton.styleFrom(backgroundColor: const Color(0x99000000), foregroundColor: Colors.white),
                onPressed: onRemove,
                icon: const Icon(Icons.close, size: 16),
              ),
            ),
        ],
      ),
    );
  }
}

/// Queued photos matching [where] still waiting to upload, or refused by the server, with retry
/// and dismiss.
class PendingUploadsCard extends StatefulWidget {
  const PendingUploadsCard({super.key, required this.queue, required this.where});

  final SitePhotoQueue queue;
  final bool Function(QueuedSitePhoto photo) where;

  @override
  State<PendingUploadsCard> createState() => _PendingUploadsCardState();
}

class _PendingUploadsCardState extends State<PendingUploadsCard> {
  bool _busy = false;

  Future<void> _run(Future<void> Function() action) async {
    setState(() => _busy = true);
    try {
      await action();
    } on Exception catch (e) {
      if (mounted) ScaffoldMessenger.maybeOf(context)?.showSnackBar(SnackBar(content: Text(describeError(context.l10n, e))));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return ListenableBuilder(
      listenable: widget.queue,
      builder: (context, _) {
        final mine = widget.queue.items.where(widget.where).toList();
        if (mine.isEmpty) return const SizedBox.shrink();
        final waiting = mine.where((p) => p.refusedReason == null).toList();
        final refused = mine.where((p) => p.refusedReason != null).toList();
        return Card(
          color: AppTheme.pending.withValues(alpha: 0.08),
          child: Column(
            children: [
              if (waiting.isNotEmpty)
                ListTile(
                  leading: const Icon(Icons.cloud_upload_outlined, color: AppTheme.pending),
                  title: Text(l10n.pendingPhotos(waiting.length)),
                  subtitle: Text(l10n.photosRetryHint),
                  trailing: _busy
                      ? const SizedBox.square(dimension: 24, child: CircularProgressIndicator(strokeWidth: 2.5))
                      : TextButton(
                          onPressed: () => _run(() => widget.queue.retry(waiting.map((p) => p.id))),
                          child: Text(l10n.retry),
                        ),
                ),
              for (final photo in refused)
                ListTile(
                  leading: const Icon(Icons.error_outline, color: AppTheme.absent),
                  title: Text(l10n.photoNotUploaded),
                  subtitle: Text(photo.refusedReason!),
                  trailing: Wrap(
                    children: [
                      IconButton(
                        tooltip: l10n.retry,
                        onPressed: _busy ? null : () => _run(() => widget.queue.retry([photo.id])),
                        icon: const Icon(Icons.refresh),
                      ),
                      IconButton(
                        tooltip: l10n.dismiss,
                        onPressed: _busy ? null : () => _run(() => widget.queue.dismiss([photo.id])),
                        icon: const Icon(Icons.delete_outline),
                      ),
                    ],
                  ),
                ),
            ],
          ),
        );
      },
    );
  }
}

/// A photo fetched from the server with the user's session; tap to view it full screen.
class RemotePhoto extends StatefulWidget {
  const RemotePhoto({super.key, required this.load, this.caption, this.size = 104});

  final Future<Uint8List> Function() load;
  final String? caption;
  final double size;

  @override
  State<RemotePhoto> createState() => _RemotePhotoState();
}

class _RemotePhotoState extends State<RemotePhoto> {
  late Future<Uint8List> _bytes = widget.load();

  void _open(Uint8List bytes) {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => Scaffold(
          appBar: AppBar(title: widget.caption == null ? null : Text(widget.caption!)),
          backgroundColor: Colors.black,
          body: InteractiveViewer(child: Center(child: Image.memory(bytes, fit: BoxFit.contain))),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return SizedBox.square(
      dimension: widget.size,
      child: FutureBuilder<Uint8List>(
        future: _bytes,
        builder: (context, snapshot) {
          final bytes = snapshot.data;
          if (bytes != null) {
            return InkWell(
              onTap: () => _open(bytes),
              borderRadius: BorderRadius.circular(12),
              child: ClipRRect(
                borderRadius: BorderRadius.circular(12),
                child: Image.memory(bytes, fit: BoxFit.cover, cacheWidth: 300),
              ),
            );
          }
          if (snapshot.hasError) {
            return Tooltip(
              message: describeError(context.l10n, snapshot.error!),
              child: IconButton.outlined(
                onPressed: () => setState(() => _bytes = widget.load()),
                icon: const Icon(Icons.broken_image_outlined),
              ),
            );
          }
          return const Center(child: CircularProgressIndicator(strokeWidth: 2.5));
        },
      ),
    );
  }
}

/// Section of a long form that folds away on a small phone. Folded content stays built
/// (offstage), so its fields still take part in validation.
class FoldingSection extends StatelessWidget {
  const FoldingSection({
    super.key,
    required this.title,
    required this.expanded,
    required this.onToggle,
    required this.child,
    this.summary,
    this.icon,
  });

  final String title;
  final String? summary;
  final IconData? icon;
  final bool expanded;
  final VoidCallback onToggle;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          ListTile(
            leading: icon == null ? null : Icon(icon, color: AppTheme.brand),
            title: Text(title, style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700)),
            subtitle: summary == null || summary!.isEmpty ? null : Text(summary!),
            trailing: Icon(expanded ? Icons.expand_less : Icons.expand_more),
            onTap: onToggle,
          ),
          Offstage(
            offstage: !expanded,
            child: TickerMode(
              enabled: expanded,
              child: Padding(padding: const EdgeInsets.fromLTRB(12, 0, 12, 12), child: child),
            ),
          ),
        ],
      ),
    );
  }
}

/// Asks whether to keep an unsent form as a draft. Returns true to keep, false to discard, null to stay.
Future<bool?> askKeepDraft(BuildContext context) {
  final l10n = context.l10n;
  return showDialog<bool>(
    context: context,
    builder: (context) => AlertDialog(
      title: Text(l10n.unsentFormTitle),
      content: Text(l10n.unsentFormBody),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context), child: Text(l10n.cancel)),
        TextButton(
          onPressed: () => Navigator.pop(context, false),
          style: TextButton.styleFrom(foregroundColor: AppTheme.absent),
          child: Text(l10n.discardDraft),
        ),
        FilledButton(onPressed: () => Navigator.pop(context, true), child: Text(l10n.keepDraft)),
      ],
    ),
  );
}

/// "Restored your unsent draft" with a way to start over.
class DraftRestoredBanner extends StatelessWidget {
  const DraftRestoredBanner({super.key, required this.onDiscard});

  final VoidCallback onDiscard;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return Card(
      color: AppTheme.brand.withValues(alpha: 0.06),
      child: ListTile(
        leading: const Icon(Icons.restore, color: AppTheme.brand),
        title: Text(l10n.draftRestored),
        trailing: TextButton(onPressed: onDiscard, child: Text(l10n.discardDraft)),
      ),
    );
  }
}
