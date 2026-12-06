/// The signed-in person's place in the hierarchy: Root > Management > Team Leader > Team Member,
/// with Office reporting to Management. Decides which tabs and actions the app shows.
class MyRole {
  final String? tier;
  final bool hasEmployee;
  final bool isManagement;
  final bool isApprover;
  final String? reportsTo;

  const MyRole({
    required this.tier,
    required this.hasEmployee,
    required this.isManagement,
    required this.isApprover,
    this.reportsTo,
  });

  /// Before the role is known (or offline at launch): show only the personal tabs.
  static const unknown = MyRole(tier: null, hasEmployee: true, isManagement: false, isApprover: false);

  factory MyRole.fromJson(Map<String, dynamic> json) => MyRole(
        tier: json['tier'] as String?,
        hasEmployee: json['hasEmployee'] == true,
        isManagement: json['isManagement'] == true,
        isApprover: json['isApprover'] == true,
        reportsTo: json['reportsTo'] as String?,
      );
}
