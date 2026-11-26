/// Represents an authenticated user according to the backend contract.
class UserModel {
  final String id;
  final String phoneNumberE164;
  final DateTime? phoneVerifiedAt;
  final String status;
  final String referralCode;
  final String? referredByUserId;
  final List<String> roles;

  const UserModel({
    required this.id,
    required this.phoneNumberE164,
    this.phoneVerifiedAt,
    required this.status,
    required this.referralCode,
    this.referredByUserId,
    required this.roles,
  });

  /// Creates a [UserModel] from a backend JSON map.
  factory UserModel.fromJson(Map<String, dynamic> json) {
    DateTime? verifiedAt;
    final verifiedRaw = json['phoneVerifiedAt'];
    if (verifiedRaw is String && verifiedRaw.isNotEmpty) {
      verifiedAt = DateTime.tryParse(verifiedRaw);
    }

    final rawRoles = json['roles'];
    final List<String> parsedRoles = rawRoles is List
        ? rawRoles.map((r) => r.toString()).toList()
        : const <String>[];

    return UserModel(
      id: json['id'] as String? ?? '',
      phoneNumberE164: json['phoneNumberE164'] as String? ?? '',
      phoneVerifiedAt: verifiedAt,
      status: json['status'] as String? ?? 'active',
      referralCode: json['referralCode'] as String? ?? '',
      referredByUserId: json['referredByUserId'] as String?,
      roles: parsedRoles,
    );
  }

  /// Converts the [UserModel] back to a JSON map.
  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'phoneNumberE164': phoneNumberE164,
      'phoneVerifiedAt': phoneVerifiedAt?.toIso8601String(),
      'status': status,
      'referralCode': referralCode,
      'referredByUserId': referredByUserId,
      'roles': roles,
    };
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is UserModel &&
          runtimeType == other.runtimeType &&
          id == other.id &&
          phoneNumberE164 == other.phoneNumberE164 &&
          phoneVerifiedAt == other.phoneVerifiedAt &&
          status == other.status &&
          referralCode == other.referralCode &&
          referredByUserId == other.referredByUserId;

  @override
  int get hashCode =>
      id.hashCode ^
      phoneNumberE164.hashCode ^
      phoneVerifiedAt.hashCode ^
      status.hashCode ^
      referralCode.hashCode ^
      referredByUserId.hashCode;
}
