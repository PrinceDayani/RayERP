import 'package:flutter/material.dart';

import '../app_scope.dart';
import '../config/theme.dart';
import '../l10n/l10n.dart';
import '../models/site_records.dart';
import '../utils/errors.dart';
import '../widgets/attendance_widgets.dart';
import '../widgets/ui.dart';

class AnnouncementCard extends StatelessWidget {
  const AnnouncementCard({super.key, required this.item, this.onDelete});

  final Announcement item;
  final VoidCallback? onDelete;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theme = Theme.of(context);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                StatusChip(
                  label: item.forTeam ? l10n.audienceTeamOf(item.teamLeader) : l10n.audienceEveryone,
                  color: item.forTeam ? AppTheme.halfDay : AppTheme.brand,
                  icon: item.forTeam ? Icons.groups_outlined : Icons.public,
                ),
                const Spacer(),
                if (onDelete != null)
                  IconButton(
                    tooltip: l10n.remove,
                    onPressed: onDelete,
                    icon: const Icon(Icons.delete_outline),
                    visualDensity: VisualDensity.compact,
                  ),
              ],
            ),
            const SizedBox(height: 8),
            Text(item.title, style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700)),
            const SizedBox(height: 6),
            Text(item.body),
            const SizedBox(height: 10),
            Text(
              '${item.author}  |  ${formatDateTime(item.createdAt)}',
              style: theme.textTheme.labelSmall?.copyWith(color: theme.colorScheme.onSurfaceVariant),
            ),
          ],
        ),
      ),
    );
  }
}

class AnnouncementsScreen extends StatefulWidget {
  const AnnouncementsScreen({super.key});

  @override
  State<AnnouncementsScreen> createState() => _AnnouncementsScreenState();
}

class _AnnouncementsScreenState extends State<AnnouncementsScreen> {
  late final AppScope _scope = AppScope.of(context);
  bool _canAnnounce = false;

  Future<Paged<Announcement>> _load(int page) async {
    final result = await _scope.siteRequests.announcements(page: page);
    if (mounted && result.canAnnounce != _canAnnounce) setState(() => _canAnnounce = result.canAnnounce);
    return result.page;
  }

  Future<void> _delete(Announcement item) async {
    final l10n = context.l10n;
    try {
      await _scope.siteRequests.deleteAnnouncement(item.id);
    } on Exception catch (e) {
      AppScope.showMessage(describeError(l10n, e));
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final me = _scope.session.user!.name;
    return Scaffold(
      appBar: AppBar(title: Text(l10n.announcements)),
      floatingActionButton: _canAnnounce
          ? FloatingActionButton.extended(
              onPressed: () => Navigator.of(context).push(
                MaterialPageRoute<void>(builder: (_) => const ComposeAnnouncementScreen()),
              ),
              icon: const Icon(Icons.campaign),
              label: Text(l10n.newAnnouncement),
            )
          : null,
      body: PagedList<Announcement>(
        load: _load,
        refreshOn: _scope.siteRequests.revision,
        emptyIcon: Icons.campaign_outlined,
        emptyText: l10n.noAnnouncements,
        bottomPadding: 96,
        itemBuilder: (context, item) => AnnouncementCard(
          item: item,
          onDelete: _canAnnounce && item.author == me ? () => _delete(item) : null,
        ),
      ),
    );
  }
}

class ComposeAnnouncementScreen extends StatefulWidget {
  const ComposeAnnouncementScreen({super.key});

  @override
  State<ComposeAnnouncementScreen> createState() => _ComposeAnnouncementScreenState();
}

class _ComposeAnnouncementScreenState extends State<ComposeAnnouncementScreen> {
  late final AppScope _scope = AppScope.of(context);
  final _formKey = GlobalKey<FormState>();
  final _title = TextEditingController();
  final _body = TextEditingController();
  List<TeamOption>? _teams;
  bool _toTeam = false;
  String? _teamLeader;
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _loadTeams();
  }

  @override
  void dispose() {
    _title.dispose();
    _body.dispose();
    super.dispose();
  }

  Future<void> _loadTeams() async {
    try {
      final teams = await _scope.siteRequests.announcementTeams();
      if (mounted) setState(() => _teams = teams);
    } on Exception {
      // Without the team list only "everyone" is offered; sending still works.
      if (mounted) setState(() => _teams = const []);
    }
  }

  Future<void> _send() async {
    final l10n = context.l10n;
    if (!_formKey.currentState!.validate()) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await _scope.siteRequests.announce(
        title: _title.text.trim(),
        body: _body.text.trim(),
        teamLeaderUserId: _toTeam ? _teamLeader : null,
      );
      AppScope.showMessage(l10n.announcementSent);
      if (mounted) Navigator.pop(context);
    } on Exception catch (e) {
      if (mounted) setState(() => _error = describeError(l10n, e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final teams = _teams ?? const <TeamOption>[];
    return Scaffold(
      appBar: AppBar(title: Text(l10n.newAnnouncement)),
      body: Form(
        key: _formKey,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            SegmentedButton<bool>(
              segments: [
                ButtonSegment(value: false, icon: const Icon(Icons.public), label: Text(l10n.audienceEveryone)),
                ButtonSegment(value: true, icon: const Icon(Icons.groups_outlined), label: Text(l10n.audienceOneTeam)),
              ],
              selected: {_toTeam},
              onSelectionChanged: teams.isEmpty && !_toTeam ? null : (s) => setState(() => _toTeam = s.first),
            ),
            if (_teams != null && teams.isEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Text(l10n.noTeamLeaders, style: Theme.of(context).textTheme.bodySmall),
              ),
            if (_toTeam) ...[
              const SizedBox(height: 16),
              DropdownButtonFormField<String>(
                initialValue: _teamLeader,
                isExpanded: true,
                decoration: InputDecoration(labelText: l10n.teamLeader),
                items: [
                  for (final t in teams)
                    DropdownMenuItem(value: t.userId, child: Text('${t.name}  (${l10n.peopleCount(t.members)})')),
                ],
                onChanged: (v) => setState(() => _teamLeader = v),
                validator: (v) => _toTeam && v == null ? l10n.required : null,
              ),
            ],
            const SizedBox(height: 16),
            TextFormField(
              controller: _title,
              maxLength: 120,
              decoration: InputDecoration(labelText: l10n.announcementTitle),
              validator: (v) => (v ?? '').trim().length < 3 ? l10n.required : null,
            ),
            const SizedBox(height: 8),
            TextFormField(
              controller: _body,
              maxLength: 2000,
              minLines: 4,
              maxLines: 10,
              decoration: InputDecoration(labelText: l10n.announcementBody, alignLabelWithHint: true),
              validator: (v) => (v ?? '').trim().isEmpty ? l10n.required : null,
            ),
            if (_error != null) ...[
              const SizedBox(height: 8),
              Text(_error!, style: TextStyle(color: Theme.of(context).colorScheme.error)),
            ],
            const SizedBox(height: 16),
            PrimaryButton(icon: Icons.send, label: l10n.sendAnnouncement, onPressed: _send, busy: _busy),
          ],
        ),
      ),
    );
  }
}
