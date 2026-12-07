import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../app_scope.dart';
import '../config/theme.dart';
import '../l10n/l10n.dart';
import '../models/site_records.dart';
import '../services/bulk_actions.dart';
import '../utils/errors.dart';
import 'attendance_widgets.dart';
import 'ui.dart';

/// What a review card needs for its decision buttons. Both callbacks are null while a decision on
/// this item, or on a selection, is being sent, so a double tap can't send twice.
class ReviewItemState {
  final bool busy;
  final VoidCallback? onApprove;
  final VoidCallback? onReject;

  const ReviewItemState({required this.busy, this.onApprove, this.onReject});
}

/// Approve / Reject buttons for a review card.
class ReviewButtons extends StatelessWidget {
  const ReviewButtons({super.key, required this.state});

  final ReviewItemState state;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return Row(
      children: [
        Expanded(
          child: OutlinedButton.icon(
            onPressed: state.onReject,
            style: OutlinedButton.styleFrom(foregroundColor: AppTheme.absent),
            icon: const Icon(Icons.close),
            label: Text(l10n.reject),
          ),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: FilledButton.icon(
            onPressed: state.onApprove,
            icon: state.busy
                ? const SizedBox.square(dimension: 18, child: CircularProgressIndicator(strokeWidth: 2))
                : const Icon(Icons.check),
            label: Text(l10n.approve),
          ),
        ),
      ],
    );
  }
}

/// A pending-review list where each item is approved or rejected on its own, or many at once after
/// "Select" (or a long press). Decided items leave the list straight away; it reloads from the
/// server whenever [refreshOn] fires (the services fire it after every decision).
class ReviewQueue<T> extends StatefulWidget {
  const ReviewQueue({
    super.key,
    required this.load,
    required this.idOf,
    required this.decideOne,
    required this.decideMany,
    required this.itemBuilder,
    required this.emptyIcon,
    required this.emptyText,
    required this.approvedText,
    required this.rejectedText,
    this.rejectTitle,
    this.refreshOn,
  });

  final Future<Paged<T>> Function(int page) load;
  final String Function(T item) idOf;
  final Future<void> Function(T item, {required bool approve, String? reason}) decideOne;
  final Future<BulkOutcome> Function(List<String> ids, {required bool approve, String? reason}) decideMany;
  final Widget Function(BuildContext context, T item, ReviewItemState state) itemBuilder;
  final IconData emptyIcon;
  final String emptyText;
  final String approvedText;
  final String rejectedText;

  /// Title of the reason prompt when rejecting one item.
  final String? rejectTitle;
  final Listenable? refreshOn;

  @override
  State<ReviewQueue<T>> createState() => _ReviewQueueState<T>();
}

class _ReviewQueueState<T> extends State<ReviewQueue<T>> {
  final List<T> _items = [];
  final Set<String> _selected = {};
  final Set<String> _deciding = {};
  bool _selecting = false;
  bool _bulkBusy = false;
  int _page = 0;
  int _total = 0;
  bool _hasMore = false;
  bool _loading = true;
  bool _loadingMore = false;
  int _generation = 0;
  Object? _error;

  @override
  void initState() {
    super.initState();
    widget.refreshOn?.addListener(_reload);
    _reload();
  }

  @override
  void didUpdateWidget(ReviewQueue<T> oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.refreshOn != widget.refreshOn) {
      oldWidget.refreshOn?.removeListener(_reload);
      widget.refreshOn?.addListener(_reload);
    }
  }

  @override
  void dispose() {
    widget.refreshOn?.removeListener(_reload);
    super.dispose();
  }

  Future<void> _reload() async {
    final generation = ++_generation;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final first = await widget.load(1);
      if (!mounted || generation != _generation) return;
      setState(() {
        _items
          ..clear()
          ..addAll(first.items);
        _page = first.page;
        _total = first.total;
        _hasMore = first.hasMore;
        final ids = _items.map(widget.idOf).toSet();
        _selected.removeWhere((id) => !ids.contains(id));
        if (_items.isEmpty) _selecting = false;
      });
    } on Exception catch (e) {
      if (mounted && generation == _generation) setState(() => _error = e);
    } finally {
      if (mounted && generation == _generation) setState(() => _loading = false);
    }
  }

  Future<void> _loadMore() async {
    final l10n = context.l10n;
    final generation = _generation;
    setState(() => _loadingMore = true);
    try {
      final next = await widget.load(_page + 1);
      if (!mounted || generation != _generation) return;
      final known = _items.map(widget.idOf).toSet();
      setState(() {
        _items.addAll(next.items.where((item) => !known.contains(widget.idOf(item))));
        _page = next.page;
        _total = next.total;
        _hasMore = next.hasMore;
      });
    } on Exception catch (e) {
      AppScope.showMessage(describeError(l10n, e));
    } finally {
      if (mounted) setState(() => _loadingMore = false);
    }
  }

  Future<String?> _askReason(int count) {
    final l10n = context.l10n;
    return askForText(
      context,
      title: count == 1 ? (widget.rejectTitle ?? l10n.rejectTitle) : l10n.rejectSelectedTitle(count),
      label: l10n.reason,
      hint: l10n.shownToEmployee,
      confirm: l10n.reject,
    );
  }

  void _removeDecided(Iterable<String> ids) {
    final gone = ids.toSet();
    _items.removeWhere((item) => gone.contains(widget.idOf(item)));
    _selected.removeAll(gone);
    _total = math.max(0, _total - gone.length);
    if (_selected.isEmpty) _selecting = false;
  }

  Future<void> _decideOne(T item, {required bool approve}) async {
    final l10n = context.l10n;
    final id = widget.idOf(item);
    if (_deciding.contains(id) || _bulkBusy) return;
    String? reason;
    if (!approve) {
      reason = await _askReason(1);
      if (reason == null || !mounted) return;
    }
    setState(() => _deciding.add(id));
    try {
      await widget.decideOne(item, approve: approve, reason: reason);
      if (!mounted) return;
      setState(() => _removeDecided([id]));
      AppScope.showMessage(approve ? widget.approvedText : widget.rejectedText);
    } on Exception catch (e) {
      AppScope.showMessage(describeError(l10n, e));
    } finally {
      if (mounted) setState(() => _deciding.remove(id));
    }
  }

  Future<void> _decideSelected({required bool approve}) async {
    final l10n = context.l10n;
    final ids = [for (final item in _items) if (_selected.contains(widget.idOf(item))) widget.idOf(item)];
    if (ids.isEmpty || _bulkBusy) return;
    String? reason;
    if (!approve) {
      reason = await _askReason(ids.length);
      if (reason == null || !mounted) return;
    }
    setState(() => _bulkBusy = true);
    try {
      final outcome = await widget.decideMany(ids, approve: approve, reason: reason);
      if (!mounted) return;
      setState(() => _removeDecided(outcome.done));
      AppScope.showMessage(
        outcome.failed.isEmpty
            ? l10n.bulkDecided(outcome.done.length)
            : l10n.bulkPartlyDecided(
                outcome.done.length,
                outcome.failed.length,
                describeError(l10n, outcome.failed.values.first),
              ),
      );
    } finally {
      if (mounted) setState(() => _bulkBusy = false);
    }
  }

  void _toggle(String id) => setState(() {
        _selecting = true;
        if (!_selected.remove(id)) _selected.add(id);
      });

  void _toggleAll(bool all) => setState(() {
        _selected.clear();
        if (all) _selected.addAll(_items.map(widget.idOf));
      });

  void _stopSelecting() => setState(() {
        _selecting = false;
        _selected.clear();
      });

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theme = Theme.of(context);
    final count = _selected.length;

    final children = <Widget>[];
    if (_loading && _items.isEmpty) {
      children.add(const Padding(padding: EdgeInsets.all(48), child: Center(child: CircularProgressIndicator())));
    } else if (_error != null && _items.isEmpty) {
      children.add(ErrorRetry(message: describeError(l10n, _error!), onRetry: _reload));
    } else if (_items.isEmpty) {
      children.add(EmptyState(icon: widget.emptyIcon, message: widget.emptyText));
    } else {
      children.add(
        SizedBox(
          height: 48,
          child: _selecting
              ? Row(
                  children: [
                    Checkbox(
                      tristate: true,
                      value: count == 0 ? false : (count == _items.length ? true : null),
                      onChanged: _bulkBusy ? null : (_) => _toggleAll(count < _items.length),
                    ),
                    Expanded(child: Text(l10n.selectedCount(count), style: theme.textTheme.titleSmall)),
                    TextButton(onPressed: _bulkBusy ? null : _stopSelecting, child: Text(l10n.clearSelection)),
                  ],
                )
              : Row(
                  children: [
                    Expanded(child: Text(l10n.pendingCount(_total), style: theme.textTheme.titleSmall)),
                    TextButton.icon(
                      onPressed: () => setState(() => _selecting = true),
                      icon: const Icon(Icons.checklist, size: 20),
                      label: Text(l10n.selectForBulk),
                    ),
                  ],
                ),
        ),
      );
      for (final item in _items) {
        final id = widget.idOf(item);
        final busy = _deciding.contains(id) || (_bulkBusy && _selected.contains(id));
        final locked = busy || _bulkBusy || _selecting;
        final card = widget.itemBuilder(
          context,
          item,
          ReviewItemState(
            busy: busy,
            onApprove: locked ? null : () => _decideOne(item, approve: true),
            onReject: locked ? null : () => _decideOne(item, approve: false),
          ),
        );
        children.add(
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: GestureDetector(
              onLongPress: _bulkBusy ? null : () => _toggle(id),
              child: _selecting
                  ? Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Checkbox(
                          value: _selected.contains(id),
                          onChanged: _bulkBusy ? null : (_) => _toggle(id),
                        ),
                        Expanded(child: card),
                      ],
                    )
                  : card,
            ),
          ),
        );
      }
      if (_hasMore) {
        children.add(
          Center(
            child: _loadingMore
                ? const Padding(padding: EdgeInsets.all(12), child: CircularProgressIndicator())
                : OutlinedButton(onPressed: _loadMore, child: Text(l10n.loadMore)),
          ),
        );
      }
    }

    return Column(
      children: [
        Expanded(
          child: RefreshIndicator(
            onRefresh: _reload,
            child: ListView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
              children: children,
            ),
          ),
        ),
        if (_selecting && _items.isNotEmpty)
          Material(
            elevation: 8,
            color: theme.colorScheme.surface,
            child: SafeArea(
              top: false,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 10, 16, 10),
                child: Row(
                  children: [
                    Expanded(
                      child: OutlinedButton(
                        onPressed: count == 0 || _bulkBusy ? null : () => _decideSelected(approve: false),
                        style: OutlinedButton.styleFrom(foregroundColor: AppTheme.absent),
                        child: FittedBox(fit: BoxFit.scaleDown, child: Text(l10n.rejectSelected(count))),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: FilledButton(
                        onPressed: count == 0 || _bulkBusy ? null : () => _decideSelected(approve: true),
                        child: _bulkBusy
                            ? const SizedBox.square(dimension: 18, child: CircularProgressIndicator(strokeWidth: 2))
                            : FittedBox(fit: BoxFit.scaleDown, child: Text(l10n.approveSelected(count))),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
      ],
    );
  }
}
