import 'dart:io';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:intl/intl.dart' show DateFormat;
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';

import '../app_scope.dart';
import '../l10n/l10n.dart';
import '../models/attendance_record.dart';
import '../utils/errors.dart';
import '../widgets/attendance_widgets.dart';
import '../widgets/ui.dart';

/// Most photos viewed or shared together.
const _maxSelected = 30;

String _photoLabel(AppLocalizations l10n, AttendancePhoto photo) => photo.photoId != null
    ? l10n.sitePhoto
    : photo.kind == MarkKind.checkIn
        ? l10n.checkInPhoto
        : l10n.checkOutPhoto;

/// Opens the share sheet with the stored copies of [photos], hidden hash included.
Future<void> _sharePhotos(BuildContext context, List<AttendancePhoto> photos) async {
  final l10n = context.l10n;
  final scope = AppScope.of(context);
  final box = context.findRenderObject() as RenderBox?;
  final origin = box == null ? null : box.localToGlobal(Offset.zero) & box.size;
  try {
    // The temporary folder is emptied when the user signs out.
    final directory = await getTemporaryDirectory();
    final files = <XFile>[];
    for (final (index, photo) in photos.indexed) {
      final bytes = await scope.attendance.photoBytes(photo);
      final stamp = DateFormat('yyyyMMdd_HHmmss', 'en_US').format(photo.at);
      final file = File('${directory.path}/ray-site_attendance_${stamp}_${index + 1}.jpg');
      await file.writeAsBytes(bytes, flush: true);
      files.add(XFile(file.path, mimeType: 'image/jpeg'));
    }
    await SharePlus.instance.share(ShareParams(files: files, sharePositionOrigin: origin));
  } on Exception catch (e) {
    AppScope.showMessage(l10n.couldNotShare(describeError(l10n, e)));
  }
}

/// Attendance photos of the days the server keeps, by day. Several can be selected to view side by
/// side or share. With [canSeeTeam] the user can switch to their team's photos.
class PhotoGalleryScreen extends StatefulWidget {
  const PhotoGalleryScreen({super.key, this.canSeeTeam = false, this.hasOwn = true});

  final bool canSeeTeam;

  /// The user has an employee record, so there are photos of their own to show.
  final bool hasOwn;

  @override
  State<PhotoGalleryScreen> createState() => _PhotoGalleryScreenState();
}

class _PhotoGalleryScreenState extends State<PhotoGalleryScreen> {
  late final AppScope _scope = AppScope.of(context);
  final _scroll = ScrollController();
  final Map<String, Future<Uint8List>> _thumbs = {};
  final Set<String> _selected = {};
  List<AttendancePhoto> _photos = const [];
  int _page = 0;
  int _retentionDays = 7;
  bool _hasMore = true;
  bool _loading = false;
  bool _selecting = false;
  bool _sharing = false;
  Object? _error;
  late bool _mine = widget.hasOwn;

  /// Counts reloads, so a reply for an earlier filter is dropped.
  int _generation = 0;

  @override
  void initState() {
    super.initState();
    _scroll.addListener(_onScroll);
    _scope.attendance.revision.addListener(_reload);
    _loadNext();
  }

  @override
  void dispose() {
    _scope.attendance.revision.removeListener(_reload);
    _scroll.dispose();
    super.dispose();
  }

  void _onScroll() {
    if (_error == null && _scroll.position.extentAfter < 600) _loadNext();
  }

  Future<void> _reload() async {
    _generation++;
    _loading = false;
    _page = 0;
    _hasMore = true;
    await _loadNext();
  }

  Future<void> _loadNext() async {
    if (_loading || !_hasMore) return;
    final generation = _generation;
    final page = _page + 1;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final result = await _scope.attendance.photoGallery(page: page, mine: _mine);
      if (!mounted || generation != _generation) return;
      final known = {if (page > 1) for (final photo in _photos) photo.key};
      setState(() {
        _photos = [
          if (page > 1) ..._photos,
          for (final photo in result.photos)
            if (!known.contains(photo.key)) photo,
        ];
        _page = page;
        _hasMore = result.hasMore;
        _retentionDays = result.retentionDays;
        _loading = false;
        final shown = {for (final photo in _photos) photo.key};
        _selected.removeWhere((key) => !shown.contains(key));
      });
      // A first page shorter than the screen never scrolls, so fetch the next one now.
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted && _scroll.hasClients) _onScroll();
      });
    } on Exception catch (e) {
      if (!mounted || generation != _generation) return;
      setState(() {
        _error = e;
        _loading = false;
      });
    }
  }

  void _switchTo({required bool mine}) {
    setState(() {
      _mine = mine;
      _photos = const [];
      _stopSelecting();
    });
    _reload();
  }

  void _stopSelecting() {
    _selecting = false;
    _selected.clear();
  }

  void _toggle(AttendancePhoto photo) {
    if (!_selected.contains(photo.key) && _selected.length >= _maxSelected) {
      AppScope.showMessage(context.l10n.photoSelectLimit(_maxSelected));
      return;
    }
    setState(() {
      _selecting = true;
      if (!_selected.remove(photo.key)) _selected.add(photo.key);
      if (_selected.isEmpty) _selecting = false;
    });
  }

  List<AttendancePhoto> get _chosen => [
        for (final photo in _photos)
          if (_selected.contains(photo.key)) photo,
      ];

  Future<void> _share() async {
    setState(() => _sharing = true);
    await _sharePhotos(context, _chosen);
    if (mounted) setState(() => _sharing = false);
  }

  void _open(Widget screen) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => screen));

  Future<Uint8List> _thumb(AttendancePhoto photo) =>
      _thumbs[photo.key] ??= _scope.attendance.photoBytes(photo, thumb: true);

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theme = Theme.of(context);
    final byDay = <DateTime, List<AttendancePhoto>>{};
    for (final photo in _photos) {
      byDay.putIfAbsent(photo.day, () => []).add(photo);
    }
    return PopScope(
      canPop: !_selecting,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) setState(_stopSelecting);
      },
      child: Stack(
        children: [
          Scaffold(
            appBar: _selecting
                ? AppBar(
                    leading: IconButton(
                      tooltip: l10n.cancel,
                      onPressed: () => setState(_stopSelecting),
                      icon: const Icon(Icons.close),
                    ),
                    title: Text(l10n.photosSelected(_selected.length)),
                    actions: [
                      IconButton(
                        tooltip: l10n.viewTogether,
                        onPressed: _selected.isEmpty ? null : () => _open(PhotoViewerScreen(photos: _chosen)),
                        icon: const Icon(Icons.grid_view),
                      ),
                      IconButton(
                        tooltip: l10n.sharePhotos,
                        onPressed: _selected.isEmpty || _sharing ? null : _share,
                        icon: const Icon(Icons.share),
                      ),
                    ],
                  )
                : AppBar(
                    title: Text(l10n.photoGallery),
                    actions: [
                      if (_photos.isNotEmpty)
                        TextButton(onPressed: () => setState(() => _selecting = true), child: Text(l10n.selectPhotos)),
                    ],
                  ),
            body: RefreshIndicator(
              onRefresh: _reload,
              child: CustomScrollView(
                controller: _scroll,
                physics: const AlwaysScrollableScrollPhysics(),
                slivers: [
                  SliverPadding(
                    padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
                    sliver: SliverToBoxAdapter(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          if (widget.canSeeTeam && widget.hasOwn) ...[
                            SegmentedButton<bool>(
                              segments: [
                                ButtonSegment(value: true, label: Text(l10n.myPhotos)),
                                ButtonSegment(value: false, label: Text(l10n.teamPhotos)),
                              ],
                              selected: {_mine},
                              onSelectionChanged: (choice) => _switchTo(mine: choice.first),
                            ),
                            const SizedBox(height: 8),
                          ],
                          Text(
                            l10n.photoGalleryNote(_retentionDays),
                            style: theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.onSurfaceVariant),
                          ),
                        ],
                      ),
                    ),
                  ),
                  for (final MapEntry(key: day, value: photos) in byDay.entries) ...[
                    SliverPadding(
                      padding: const EdgeInsets.symmetric(horizontal: 16),
                      sliver: SliverToBoxAdapter(child: SectionHeader(formatDay(day))),
                    ),
                    SliverPadding(
                      padding: const EdgeInsets.symmetric(horizontal: 16),
                      sliver: SliverGrid.builder(
                        gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
                          maxCrossAxisExtent: 150,
                          mainAxisSpacing: 8,
                          crossAxisSpacing: 8,
                          childAspectRatio: 3 / 4,
                        ),
                        itemCount: photos.length,
                        itemBuilder: (context, i) => _tile(l10n, theme, photos[i]),
                      ),
                    ),
                  ],
                  SliverToBoxAdapter(child: _footer(l10n)),
                ],
              ),
            ),
          ),
          if (_sharing) ProgressOverlay(message: l10n.preparingPhotos),
        ],
      ),
    );
  }

  Widget _footer(AppLocalizations l10n) {
    final error = _error;
    if (error != null) return ErrorRetry(message: describeError(l10n, error), onRetry: _loadNext);
    if (_loading) {
      return const Padding(padding: EdgeInsets.all(32), child: Center(child: CircularProgressIndicator()));
    }
    if (_photos.isEmpty) {
      return EmptyState(icon: Icons.photo_library_outlined, message: l10n.photoGalleryEmpty(_retentionDays));
    }
    return const SizedBox(height: 32);
  }

  Widget _tile(AppLocalizations l10n, ThemeData theme, AttendancePhoto photo) {
    final selected = _selected.contains(photo.key);
    return Semantics(
      button: true,
      selected: selected,
      label: '${photo.personName}, ${_photoLabel(l10n, photo)}, ${formatTime(photo.at)}',
      excludeSemantics: true,
      child: Material(
        color: theme.colorScheme.surfaceContainerHighest,
        borderRadius: BorderRadius.circular(10),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: () => _selecting
              ? _toggle(photo)
              : _open(PhotoViewerScreen(photos: _photos, initialIndex: _photos.indexOf(photo))),
          onLongPress: () => _toggle(photo),
          child: Stack(
            fit: StackFit.expand,
            children: [
              FutureBuilder<Uint8List>(
                future: _thumb(photo),
                builder: (context, snapshot) {
                  final bytes = snapshot.data;
                  if (bytes != null) return Image.memory(bytes, fit: BoxFit.cover, gaplessPlayback: true);
                  if (snapshot.hasError) {
                    return IconButton(
                      tooltip: l10n.retry,
                      onPressed: () => setState(() => _thumbs.remove(photo.key)),
                      icon: const Icon(Icons.refresh),
                    );
                  }
                  return const Center(child: SizedBox.square(dimension: 20, child: CircularProgressIndicator(strokeWidth: 2)));
                },
              ),
              Align(
                alignment: Alignment.bottomCenter,
                child: Container(
                  width: double.infinity,
                  color: const Color(0x99000000),
                  padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 3),
                  child: _Lines(
                    [if (!_mine) photo.personName, formatTime(photo.at)],
                    style: theme.textTheme.labelSmall?.copyWith(color: Colors.white),
                  ),
                ),
              ),
              if (_selecting)
                Align(
                  alignment: Alignment.topRight,
                  child: Padding(
                    padding: const EdgeInsets.all(6),
                    child: Icon(
                      selected ? Icons.check_circle : Icons.radio_button_unchecked,
                      color: selected ? theme.colorScheme.primary : Colors.white,
                      shadows: const [Shadow(blurRadius: 4)],
                    ),
                  ),
                ),
              if (selected)
                DecoratedBox(
                  decoration: BoxDecoration(
                    border: Border.all(color: theme.colorScheme.primary, width: 3),
                    borderRadius: BorderRadius.circular(10),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Caption lines that are each cut off on their own, so a long name never hides the time.
class _Lines extends StatelessWidget {
  const _Lines(this.lines, {this.style});

  final List<String> lines;
  final TextStyle? style;

  @override
  Widget build(BuildContext context) => Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [for (final line in lines) Text(line, maxLines: 1, overflow: TextOverflow.ellipsis, style: style)],
      );
}

/// Shows [photos] side by side, or one at a time from [initialIndex]; either way they can be shared.
class PhotoViewerScreen extends StatefulWidget {
  const PhotoViewerScreen({super.key, required this.photos, this.initialIndex, this.title});

  final List<AttendancePhoto> photos;

  /// Null opens the side-by-side view (a single photo always opens full size).
  final int? initialIndex;
  final String? title;

  @override
  State<PhotoViewerScreen> createState() => _PhotoViewerScreenState();
}

class _PhotoViewerScreenState extends State<PhotoViewerScreen> {
  late final AppScope _scope = AppScope.of(context);
  final Map<String, Future<Uint8List>> _loaded = {};
  late int? _index = widget.initialIndex ?? (widget.photos.length == 1 ? 0 : null);
  late final bool _startedTogether = _index == null;
  PageController? _pager;
  bool _sharing = false;

  @override
  void initState() {
    super.initState();
    final index = _index;
    if (index != null) _pager = PageController(initialPage: index);
  }

  @override
  void dispose() {
    _pager?.dispose();
    super.dispose();
  }

  Future<Uint8List> _photo(AttendancePhoto photo) => _loaded[photo.key] ??= _scope.attendance.photoBytes(photo);

  void _enlarge(int index) {
    _pager?.dispose();
    setState(() {
      _pager = PageController(initialPage: index);
      _index = index;
    });
  }

  Future<void> _share() async {
    final index = _index;
    setState(() => _sharing = true);
    await _sharePhotos(context, index == null ? widget.photos : [widget.photos[index]]);
    if (mounted) setState(() => _sharing = false);
  }

  Widget _image(AttendancePhoto photo, {int? cacheWidth}) => FutureBuilder<Uint8List>(
        future: _photo(photo),
        builder: (context, snapshot) {
          final bytes = snapshot.data;
          if (bytes != null) return Image.memory(bytes, fit: BoxFit.contain, cacheWidth: cacheWidth, gaplessPlayback: true);
          final error = snapshot.error;
          if (error != null) {
            return SingleChildScrollView(
              child: ErrorRetry(
                message: describeError(context.l10n, error),
                onRetry: () => setState(() => _loaded.remove(photo.key)),
              ),
            );
          }
          return const Center(child: CircularProgressIndicator());
        },
      );

  String _caption(AppLocalizations l10n, AttendancePhoto photo) =>
      '${_photoLabel(l10n, photo)}  |  ${formatDay(photo.day)}, ${formatTime(photo.at)}';

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theme = Theme.of(context);
    final photos = widget.photos;
    final index = _index;
    final backToGrid = _startedTogether && index != null;
    return PopScope(
      canPop: !backToGrid,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) setState(() => _index = null);
      },
      child: Stack(
        children: [
          Scaffold(
            appBar: AppBar(
              title: Text(index == null ? (widget.title ?? l10n.photosCount(photos.length)) : '${index + 1} / ${photos.length}'),
              actions: [
                IconButton(tooltip: l10n.sharePhotos, onPressed: _sharing ? null : _share, icon: const Icon(Icons.share)),
              ],
            ),
            body: SafeArea(
              child: index == null
                  ? GridView.builder(
                      padding: const EdgeInsets.all(8),
                      gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
                        maxCrossAxisExtent: 320,
                        mainAxisSpacing: 8,
                        crossAxisSpacing: 8,
                        childAspectRatio: 0.62,
                      ),
                      itemCount: photos.length,
                      itemBuilder: (context, i) => Card(
                        margin: EdgeInsets.zero,
                        clipBehavior: Clip.antiAlias,
                        child: InkWell(
                          onTap: () => _enlarge(i),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              Expanded(child: _image(photos[i], cacheWidth: 640)),
                              Padding(
                                padding: const EdgeInsets.all(8),
                                child: _Lines(
                                  [
                                    photos[i].personName,
                                    _photoLabel(l10n, photos[i]),
                                    '${formatDay(photos[i].day)}, ${formatTime(photos[i].at)}',
                                  ],
                                  style: theme.textTheme.labelSmall,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    )
                  : Column(
                      children: [
                        Expanded(
                          child: PageView.builder(
                            controller: _pager,
                            itemCount: photos.length,
                            onPageChanged: (i) => setState(() => _index = i),
                            itemBuilder: (context, i) => InteractiveViewer(maxScale: 5, child: _image(photos[i])),
                          ),
                        ),
                        Padding(
                          padding: const EdgeInsets.all(12),
                          child: Text(
                            '${photos[index].personName}\n${_caption(l10n, photos[index])}',
                            textAlign: TextAlign.center,
                            style: theme.textTheme.bodySmall,
                          ),
                        ),
                      ],
                    ),
            ),
          ),
          if (_sharing) ProgressOverlay(message: l10n.preparingPhotos),
        ],
      ),
    );
  }
}
