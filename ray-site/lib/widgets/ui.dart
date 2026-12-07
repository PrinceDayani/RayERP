import 'package:flutter/material.dart';

import '../config/theme.dart';
import '../l10n/l10n.dart';
import '../models/site_records.dart';
import '../utils/errors.dart';

/// Full Ray Infrastructures logo (emblem + wordmark).
class RayLogo extends StatelessWidget {
  const RayLogo({super.key, this.height = 48});

  final double height;

  @override
  Widget build(BuildContext context) =>
      Image.asset('assets/brand/ray_logo.png', height: height, fit: BoxFit.contain, semanticLabel: 'Ray Infrastructures');
}

/// The square RAY emblem.
class RayMark extends StatelessWidget {
  const RayMark({super.key, this.size = 28});

  final double size;

  @override
  Widget build(BuildContext context) =>
      Image.asset('assets/brand/ray_mark.png', width: size, height: size, fit: BoxFit.contain, excludeFromSemantics: true);
}

class BrandTitle extends StatelessWidget {
  const BrandTitle(this.title, {super.key});

  final String title;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        const RayMark(size: 26),
        const SizedBox(width: 10),
        Flexible(child: Text(title, overflow: TextOverflow.ellipsis)),
      ],
    );
  }
}

class SectionHeader extends StatelessWidget {
  const SectionHeader(this.title, {super.key, this.trailing});

  final String title;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(4, 20, 4, 8),
      child: Row(
        children: [
          Expanded(
            child: Text(
              title,
              style: Theme.of(context).textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700, letterSpacing: 0.2),
            ),
          ),
          ?trailing,
        ],
      ),
    );
  }
}

class StatTile extends StatelessWidget {
  const StatTile({super.key, required this.label, required this.value, this.color, this.icon, this.onTap});

  final String label;
  final String value;
  final Color? color;
  final IconData? icon;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tint = color ?? theme.colorScheme.primary;
    return Card(
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(16),
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (icon != null) ...[Icon(icon, size: 20, color: tint), const SizedBox(height: 8)],
              Text(value, style: theme.textTheme.headlineSmall?.copyWith(color: tint, fontWeight: FontWeight.w800)),
              const SizedBox(height: 2),
              Text(label, style: theme.textTheme.labelMedium, maxLines: 2, overflow: TextOverflow.ellipsis),
            ],
          ),
        ),
      ),
    );
  }
}

class EmptyState extends StatelessWidget {
  const EmptyState({super.key, required this.icon, required this.message});

  final IconData icon;
  final String message;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 32, vertical: 48),
      child: Column(
        children: [
          Container(
            padding: const EdgeInsets.all(18),
            decoration: BoxDecoration(color: AppTheme.brand.withValues(alpha: 0.08), shape: BoxShape.circle),
            child: Icon(icon, size: 36, color: AppTheme.brand),
          ),
          const SizedBox(height: 16),
          Text(
            message,
            textAlign: TextAlign.center,
            style: theme.textTheme.bodyMedium?.copyWith(color: theme.colorScheme.onSurfaceVariant),
          ),
        ],
      ),
    );
  }
}

class QuickAction extends StatelessWidget {
  const QuickAction({super.key, required this.icon, required this.label, required this.onTap, this.color});

  final IconData icon;
  final String label;
  final VoidCallback onTap;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final tint = color ?? AppTheme.brand;
    return Card(
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(16),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 14),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(color: tint.withValues(alpha: 0.1), borderRadius: BorderRadius.circular(12)),
                child: Icon(icon, color: tint),
              ),
              const SizedBox(height: 8),
              Text(
                label,
                textAlign: TextAlign.center,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: Theme.of(context).textTheme.labelMedium?.copyWith(fontWeight: FontWeight.w600),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Generic status word for requests, incidents and approvals.
String statusWord(AppLocalizations l10n, String status) => switch (status) {
      'pending' => l10n.wordPending,
      'approved' || 'auto-approved' => l10n.wordApproved,
      'rejected' => l10n.wordRejected,
      'fulfilled' => l10n.wordFulfilled,
      'open' => l10n.wordOpen,
      'acknowledged' => l10n.wordAcknowledged,
      'resolved' => l10n.wordResolved,
      'cancelled' => l10n.leaveStatusCancelled,
      'investigating' => l10n.wordInvestigating,
      'closed' => l10n.wordClosed,
      'received' => l10n.wordReceived,
      'submitted' => l10n.wordSubmitted,
      'draft' => l10n.wordDraft,
      _ => status,
    };

/// Asks for a short note (e.g. a rejection reason). Returns null when cancelled.
Future<String?> askForText(
  BuildContext context, {
  required String title,
  required String label,
  String? hint,
  required String confirm,
  bool required = true,
}) {
  return showDialog<String>(
    context: context,
    builder: (_) => _TextPromptDialog(title: title, label: label, hint: hint, confirm: confirm, required: required),
  );
}

class _TextPromptDialog extends StatefulWidget {
  const _TextPromptDialog({required this.title, required this.label, this.hint, required this.confirm, required this.required});

  final String title;
  final String label;
  final String? hint;
  final String confirm;
  final bool required;

  @override
  State<_TextPromptDialog> createState() => _TextPromptDialogState();
}

class _TextPromptDialogState extends State<_TextPromptDialog> {
  final _text = TextEditingController();

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final value = _text.text.trim();
    return AlertDialog(
      title: Text(widget.title),
      content: TextField(
        controller: _text,
        autofocus: true,
        maxLength: 500,
        maxLines: 3,
        decoration: InputDecoration(labelText: widget.label, hintText: widget.hint),
        onChanged: (_) => setState(() {}),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context), child: Text(context.l10n.cancel)),
        FilledButton(
          onPressed: widget.required && value.isEmpty ? null : () => Navigator.pop(context, value),
          child: Text(widget.confirm),
        ),
      ],
    );
  }
}

/// Paginated, pull-to-refresh list that reloads when [refreshOn] fires (e.g. after a decision).
class PagedList<T> extends StatefulWidget {
  const PagedList({
    super.key,
    required this.load,
    required this.itemBuilder,
    required this.emptyIcon,
    required this.emptyText,
    this.refreshOn,
    this.header,
    this.bottomPadding = 24,
  });

  final Future<Paged<T>> Function(int page) load;
  final Widget Function(BuildContext context, T item) itemBuilder;
  final IconData emptyIcon;
  final String emptyText;
  final Listenable? refreshOn;
  final Widget? header;
  final double bottomPadding;

  @override
  State<PagedList<T>> createState() => _PagedListState<T>();
}

class _PagedListState<T> extends State<PagedList<T>> {
  final List<T> _items = [];
  int _page = 0;
  bool _hasMore = false;
  bool _loading = true;
  bool _loadingMore = false;
  Object? _error;

  @override
  void initState() {
    super.initState();
    widget.refreshOn?.addListener(_reload);
    _reload();
  }

  @override
  void dispose() {
    widget.refreshOn?.removeListener(_reload);
    super.dispose();
  }

  Future<void> _reload() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final first = await widget.load(1);
      if (!mounted) return;
      setState(() {
        _items
          ..clear()
          ..addAll(first.items);
        _page = first.page;
        _hasMore = first.hasMore;
      });
    } on Exception catch (e) {
      if (mounted) setState(() => _error = e);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _loadMore() async {
    setState(() => _loadingMore = true);
    try {
      final next = await widget.load(_page + 1);
      if (!mounted) return;
      setState(() {
        _items.addAll(next.items);
        _page = next.page;
        _hasMore = next.hasMore;
      });
    } on Exception catch (e) {
      if (mounted) setState(() => _error = e);
    } finally {
      if (mounted) setState(() => _loadingMore = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final children = <Widget>[
      ?widget.header,
      if (_loading && _items.isEmpty)
        const Padding(padding: EdgeInsets.all(48), child: Center(child: CircularProgressIndicator()))
      else if (_error != null && _items.isEmpty)
        _ErrorBox(message: describeError(l10n, _error!), onRetry: _reload)
      else if (_items.isEmpty)
        EmptyState(icon: widget.emptyIcon, message: widget.emptyText)
      else ...[
        for (final item in _items)
          Padding(padding: const EdgeInsets.only(bottom: 12), child: widget.itemBuilder(context, item)),
        if (_hasMore)
          Center(
            child: _loadingMore
                ? const Padding(padding: EdgeInsets.all(12), child: CircularProgressIndicator())
                : OutlinedButton(onPressed: _loadMore, child: Text(l10n.loadMore)),
          ),
      ],
    ];
    return RefreshIndicator(
      onRefresh: _reload,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: EdgeInsets.fromLTRB(16, 12, 16, widget.bottomPadding),
        children: children,
      ),
    );
  }
}

class _ErrorBox extends StatelessWidget {
  const _ErrorBox({required this.message, required this.onRetry});

  final String message;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.all(24),
      child: Column(
        children: [
          Icon(Icons.cloud_off_outlined, size: 40, color: Theme.of(context).colorScheme.error),
          const SizedBox(height: 12),
          Text(message, textAlign: TextAlign.center),
          const SizedBox(height: 12),
          OutlinedButton.icon(onPressed: onRetry, icon: const Icon(Icons.refresh), label: Text(context.l10n.retry)),
        ],
      ),
    );
  }
}
