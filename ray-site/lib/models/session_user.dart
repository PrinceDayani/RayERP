class SessionUser {
  final String id;
  final String name;
  final String email;
  final String role;

  const SessionUser({required this.id, required this.name, required this.email, required this.role});

  factory SessionUser.fromJson(Map<String, dynamic> json) {
    final role = json['role'];
    return SessionUser(
      id: (json['_id'] ?? '').toString(),
      name: (json['name'] ?? '').toString(),
      email: (json['email'] ?? '').toString(),
      role: role is Map ? (role['name'] ?? '').toString() : (role ?? '').toString(),
    );
  }

  Map<String, dynamic> toJson() => {'_id': id, 'name': name, 'email': email, 'role': role};

  String get firstName => name.trim().split(' ').first;

  String get initials => name
      .split(' ')
      .where((part) => part.isNotEmpty)
      .take(2)
      .map((part) => part[0])
      .join()
      .toUpperCase();
}
