import 'package:flutter/material.dart';

import '../app_scope.dart';
import '../l10n/l10n.dart';
import '../models/role.dart';
import '../widgets/ui.dart';
import 'announcements_screen.dart';
import 'incidents_screen.dart';
import 'leave_screen.dart';
import 'material_requests_screen.dart';
import 'photo_gallery_screen.dart';
import 'profile_screen.dart';

String tierLabel(AppLocalizations l10n, String? tier) => switch (tier) {
      'management' => l10n.tierManagement,
      'team_leader' => l10n.tierTeamLeader,
      'team_member' => l10n.tierTeamMember,
      'office' => l10n.tierOffice,
      _ => l10n.tierNotSet,
    };

/// Everything that is not a bottom tab: requests, safety, announcements, leave (for reviewers),
/// profile and sign-out.
class MoreScreen extends StatelessWidget {
  const MoreScreen({super.key, required this.role, required this.onSignOut});

  final MyRole role;
  final VoidCallback onSignOut;

  void _open(BuildContext context, Widget screen) =>
      Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => screen));

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theme = Theme.of(context);
    final user = AppScope.of(context).session.user!;
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Card(
          child: ListTile(
            contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            leading: CircleAvatar(radius: 24, child: Text(user.initials)),
            title: Text(user.name, style: theme.textTheme.titleMedium),
            subtitle: Text(
              [
                if (role.hasEmployee) tierLabel(l10n, role.tier),
                if (role.reportsTo != null) l10n.reportsTo(role.reportsTo!),
              ].join('  |  '),
            ),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => _open(context, const ProfileScreen()),
          ),
        ),
        // Without an Employee record (and not a reviewer) only this tab is shown; say why.
        if (!role.hasEmployee && !role.isApprover)
          Card(
            color: theme.colorScheme.secondaryContainer,
            child: ListTile(
              contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
              leading: Icon(Icons.link_off, color: theme.colorScheme.onSecondaryContainer),
              title: Text(l10n.noEmployeeTitle, style: theme.textTheme.titleSmall),
              subtitle: Text(l10n.noEmployeeBody),
            ),
          ),
        SectionHeader(l10n.sectionSite),
        Card(
          child: Column(
            children: [
              _Item(
                icon: Icons.inventory_2_outlined,
                title: l10n.materialRequests,
                subtitle: l10n.materialRequestsHint,
                onTap: () => _open(context, const MaterialRequestsScreen()),
              ),
              const Divider(height: 1),
              _Item(
                icon: Icons.health_and_safety_outlined,
                title: l10n.safetyReports,
                subtitle: l10n.safetyReportsHint,
                onTap: () => _open(context, const IncidentsScreen()),
              ),
              const Divider(height: 1),
              _Item(
                icon: Icons.campaign_outlined,
                title: l10n.announcements,
                subtitle: role.isManagement
                    ? l10n.announcementsHintManagement
                    : role.tier == 'team_leader'
                        ? l10n.announcementsHintTeamLeader
                        : l10n.announcementsHint,
                onTap: () => _open(context, const AnnouncementsScreen()),
              ),
              if (role.isApprover || role.hasEmployee) ...[
                const Divider(height: 1),
                _Item(
                  icon: Icons.photo_library_outlined,
                  title: l10n.photoGallery,
                  subtitle: l10n.photoGalleryHint,
                  onTap: () => _open(context, PhotoGalleryScreen(canSeeTeam: role.isApprover, hasOwn: role.hasEmployee)),
                ),
              ],
              if (role.isApprover && role.hasEmployee) ...[
                const Divider(height: 1),
                _Item(
                  icon: Icons.beach_access_outlined,
                  title: l10n.myLeave,
                  subtitle: l10n.myLeaveHint,
                  onTap: () => _open(context, Scaffold(appBar: AppBar(title: Text(l10n.myLeave)), body: const LeaveScreen())),
                ),
              ],
            ],
          ),
        ),
        SectionHeader(l10n.account),
        Card(
          child: Column(
            children: [
              _Item(
                icon: Icons.manage_accounts_outlined,
                title: l10n.profileAndSettings,
                onTap: () => _open(context, const ProfileScreen()),
              ),
              const Divider(height: 1),
              _Item(icon: Icons.logout, title: l10n.signOut, onTap: onSignOut, destructive: true),
            ],
          ),
        ),
        const SizedBox(height: 32),
        const Center(child: RayLogo(height: 36)),
        const SizedBox(height: 6),
        Center(
          child: Text(
            l10n.poweredBy,
            style: theme.textTheme.labelSmall?.copyWith(color: theme.colorScheme.onSurfaceVariant),
          ),
        ),
        const SizedBox(height: 16),
      ],
    );
  }
}

class _Item extends StatelessWidget {
  const _Item({required this.icon, required this.title, this.subtitle, required this.onTap, this.destructive = false});

  final IconData icon;
  final String title;
  final String? subtitle;
  final VoidCallback onTap;
  final bool destructive;

  @override
  Widget build(BuildContext context) {
    final color = destructive ? Theme.of(context).colorScheme.error : Theme.of(context).colorScheme.primary;
    return ListTile(
      leading: Icon(icon, color: color),
      title: Text(title, style: destructive ? TextStyle(color: color) : null),
      subtitle: subtitle == null ? null : Text(subtitle!),
      trailing: destructive ? null : const Icon(Icons.chevron_right),
      onTap: onTap,
    );
  }
}
