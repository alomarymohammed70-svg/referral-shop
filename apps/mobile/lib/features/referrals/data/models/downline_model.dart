import '../../../../core/network/api_exceptions.dart';

/// Represents a single referred user in the authenticated user's downline.
///
/// [maskedPhone] is used strictly as provided by the backend.
class DownlineItemModel {
  final int level;
  final String maskedPhone;
  final String referralCode;
  final String status;
  final DateTime joinedAt;

  const DownlineItemModel({
    required this.level,
    required this.maskedPhone,
    required this.referralCode,
    required this.status,
    required this.joinedAt,
  });

  factory DownlineItemModel.fromJson(Map<String, dynamic> json) {
    return DownlineItemModel(
      level: _requireInt(json['level'], 'level'),
      maskedPhone: _requireNonEmptyString(json['maskedPhone'], 'maskedPhone'),
      referralCode: _requireNonEmptyString(json['referralCode'], 'referralCode'),
      status: _requireNonEmptyString(json['status'], 'status'),
      joinedAt: _requireDateTime(json['joinedAt'], 'joinedAt'),
    );
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is DownlineItemModel &&
          runtimeType == other.runtimeType &&
          level == other.level &&
          maskedPhone == other.maskedPhone &&
          referralCode == other.referralCode &&
          status == other.status &&
          joinedAt == other.joinedAt;

  @override
  int get hashCode =>
      Object.hash(level, maskedPhone, referralCode, status, joinedAt);
}

/// Summary counts across levels 1..3 returned by `GET /api/referrals/downline`.
class DownlineSummaryModel {
  final int totalCount;
  final int level1Count;
  final int level2Count;
  final int level3Count;

  const DownlineSummaryModel({
    required this.totalCount,
    required this.level1Count,
    required this.level2Count,
    required this.level3Count,
  });

  factory DownlineSummaryModel.fromJson(Map<String, dynamic> json) {
    return DownlineSummaryModel(
      totalCount: _requireInt(json['totalCount'], 'totalCount'),
      level1Count: _requireInt(json['level1Count'], 'level1Count'),
      level2Count: _requireInt(json['level2Count'], 'level2Count'),
      level3Count: _requireInt(json['level3Count'], 'level3Count'),
    );
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is DownlineSummaryModel &&
          runtimeType == other.runtimeType &&
          totalCount == other.totalCount &&
          level1Count == other.level1Count &&
          level2Count == other.level2Count &&
          level3Count == other.level3Count;

  @override
  int get hashCode =>
      Object.hash(totalCount, level1Count, level2Count, level3Count);
}

/// Paginated response returned by `GET /api/referrals/downline`.
class DownlineResponseModel {
  final DownlineSummaryModel summary;
  final List<DownlineItemModel> items;
  final int limit;
  final int offset;
  final bool hasMore;

  const DownlineResponseModel({
    required this.summary,
    required this.items,
    required this.limit,
    required this.offset,
    required this.hasMore,
  });

  factory DownlineResponseModel.fromJson(Map<String, dynamic> json) {
    final rawSummary = json['summary'];
    if (rawSummary is! Map<String, dynamic>) {
      throw const ValidationException(
        'استجابة غير صالحة لملخص شبكة الإحالات.',
      );
    }

    final rawItems = json['items'];
    if (rawItems is! List) {
      throw const ValidationException(
        'استجابة غير صالحة لقائمة الإحالات من الخادم.',
      );
    }

    final parsedItems = <DownlineItemModel>[];
    for (final raw in rawItems) {
      if (raw is! Map<String, dynamic>) {
        throw const ValidationException(
          'استجابة غير صالحة لعنصر في قائمة الإحالات.',
        );
      }
      parsedItems.add(DownlineItemModel.fromJson(raw));
    }

    return DownlineResponseModel(
      summary: DownlineSummaryModel.fromJson(rawSummary),
      items: List<DownlineItemModel>.unmodifiable(parsedItems),
      limit: _requireInt(json['limit'], 'limit'),
      offset: _requireInt(json['offset'], 'offset'),
      hasMore: _requireBool(json['hasMore'], 'hasMore'),
    );
  }
}

String _requireNonEmptyString(Object? value, String field) {
  if (value is String && value.trim().isNotEmpty) {
    return value.trim();
  }
  throw ValidationException('استجابة غير صالحة من الخادم: حقل $field مفقود.');
}

int _requireInt(Object? value, String field) {
  if (value is int) return value;
  throw ValidationException('استجابة غير صالحة من الخادم: حقل $field غير صالح.');
}

bool _requireBool(Object? value, String field) {
  if (value is bool) return value;
  throw ValidationException('استجابة غير صالحة من الخادم: حقل $field غير صالح.');
}

DateTime _requireDateTime(Object? value, String field) {
  if (value is String) {
    final parsed = DateTime.tryParse(value);
    if (parsed != null) return parsed;
  }
  throw ValidationException('استجابة غير صالحة من الخادم: حقل $field غير صالح.');
}
