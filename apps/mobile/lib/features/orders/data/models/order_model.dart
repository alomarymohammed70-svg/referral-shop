import 'order_item_model.dart';

/// The lifecycle status of an order as defined by the Backend.
enum OrderStatus {
  pending('PENDING'),
  approved('APPROVED'),
  rejected('REJECTED'),
  completed('COMPLETED'),
  cancelled('CANCELLED');

  final String value;
  const OrderStatus(this.value);

  /// Safe deserialization from backend string status.
  static OrderStatus fromString(String? raw) {
    if (raw == null || raw.trim().isEmpty) return OrderStatus.pending;
    final normalized = raw.trim().toUpperCase();
    return OrderStatus.values.firstWhere(
      (s) => s.value == normalized,
      orElse: () => OrderStatus.pending,
    );
  }

  /// Converts this status to its backend-expected uppercase string.
  String toBackendString() => value;
}

/// Represents an immutable order record as returned by the Backend API.
///
/// Financial precision rule:
/// [subtotal], [discountAmount], [shippingAmount], and [totalAmount]
/// are preserved strictly as [String] to prevent binary floating-point representation
/// and rounding discrepancies.
class OrderModel {
  final String id;
  final String userId;
  final String orderNumber;
  final String idempotencyKey;
  final OrderStatus status;
  final String subtotal;
  final String discountAmount;
  final String shippingAmount;
  final String totalAmount;
  final String currency;
  final String? customerNameSnapshot;
  final String? customerPhoneSnapshot;
  final String? customerAddressSnapshot;
  final DateTime createdAt;
  final DateTime updatedAt;
  final DateTime? approvedAt;
  final DateTime? completedAt;
  final DateTime? rejectedAt;
  final DateTime? cancelledAt;
  final String? rejectionReason;
  final String? cancellationReason;
  final String? createdBy;
  final String? updatedBy;
  final List<OrderItemModel> items;

  const OrderModel({
    required this.id,
    required this.userId,
    required this.orderNumber,
    required this.idempotencyKey,
    required this.status,
    required this.subtotal,
    required this.discountAmount,
    required this.shippingAmount,
    required this.totalAmount,
    required this.currency,
    this.customerNameSnapshot,
    this.customerPhoneSnapshot,
    this.customerAddressSnapshot,
    required this.createdAt,
    required this.updatedAt,
    this.approvedAt,
    this.completedAt,
    this.rejectedAt,
    this.cancelledAt,
    this.rejectionReason,
    this.cancellationReason,
    this.createdBy,
    this.updatedBy,
    required this.items,
  });

  /// Creates an [OrderModel] from a backend JSON map.
  factory OrderModel.fromJson(Map<String, dynamic> json) {
    DateTime parsedCreatedAt;
    final rawCreatedAt = json['createdAt'];
    if (rawCreatedAt is String && rawCreatedAt.isNotEmpty) {
      parsedCreatedAt = DateTime.tryParse(rawCreatedAt) ?? DateTime.now();
    } else {
      parsedCreatedAt = DateTime.now();
    }

    DateTime parsedUpdatedAt;
    final rawUpdatedAt = json['updatedAt'];
    if (rawUpdatedAt is String && rawUpdatedAt.isNotEmpty) {
      parsedUpdatedAt = DateTime.tryParse(rawUpdatedAt) ?? parsedCreatedAt;
    } else {
      parsedUpdatedAt = parsedCreatedAt;
    }

    DateTime? parseNullableDate(dynamic raw) {
      if (raw is String && raw.isNotEmpty) {
        return DateTime.tryParse(raw);
      }
      return null;
    }

    final rawItems = json['items'];
    final itemsList = (rawItems is List)
        ? rawItems
            .whereType<Map<String, dynamic>>()
            .map(OrderItemModel.fromJson)
            .toList()
        : <OrderItemModel>[];

    return OrderModel(
      id: json['id'] as String? ?? '',
      userId: json['userId'] as String? ?? '',
      orderNumber: json['orderNumber'] as String? ?? '',
      idempotencyKey: json['idempotencyKey'] as String? ?? '',
      status: OrderStatus.fromString(json['status'] as String?),
      subtotal: json['subtotal']?.toString() ?? '0.00',
      discountAmount: json['discountAmount']?.toString() ?? '0.00',
      shippingAmount: json['shippingAmount']?.toString() ?? '0.00',
      totalAmount: json['totalAmount']?.toString() ?? '0.00',
      currency: json['currency'] as String? ?? 'YER',
      customerNameSnapshot: json['customerNameSnapshot'] as String?,
      customerPhoneSnapshot: json['customerPhoneSnapshot'] as String?,
      customerAddressSnapshot: json['customerAddressSnapshot'] as String?,
      createdAt: parsedCreatedAt,
      updatedAt: parsedUpdatedAt,
      approvedAt: parseNullableDate(json['approvedAt']),
      completedAt: parseNullableDate(json['completedAt']),
      rejectedAt: parseNullableDate(json['rejectedAt']),
      cancelledAt: parseNullableDate(json['cancelledAt']),
      rejectionReason: json['rejectionReason'] as String?,
      cancellationReason: json['cancellationReason'] as String?,
      createdBy: json['createdBy'] as String?,
      updatedBy: json['updatedBy'] as String?,
      items: itemsList,
    );
  }

  /// Converts this model back to a JSON-compatible map.
  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'userId': userId,
      'orderNumber': orderNumber,
      'idempotencyKey': idempotencyKey,
      'status': status.toBackendString(),
      'subtotal': subtotal,
      'discountAmount': discountAmount,
      'shippingAmount': shippingAmount,
      'totalAmount': totalAmount,
      'currency': currency,
      'customerNameSnapshot': customerNameSnapshot,
      'customerPhoneSnapshot': customerPhoneSnapshot,
      'customerAddressSnapshot': customerAddressSnapshot,
      'createdAt': createdAt.toIso8601String(),
      'updatedAt': updatedAt.toIso8601String(),
      'approvedAt': approvedAt?.toIso8601String(),
      'completedAt': completedAt?.toIso8601String(),
      'rejectedAt': rejectedAt?.toIso8601String(),
      'cancelledAt': cancelledAt?.toIso8601String(),
      'rejectionReason': rejectionReason,
      'cancellationReason': cancellationReason,
      'createdBy': createdBy,
      'updatedBy': updatedBy,
      'items': items.map((i) => i.toJson()).toList(),
    };
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is OrderModel &&
          runtimeType == other.runtimeType &&
          id == other.id &&
          userId == other.userId &&
          orderNumber == other.orderNumber &&
          idempotencyKey == other.idempotencyKey &&
          status == other.status &&
          subtotal == other.subtotal &&
          discountAmount == other.discountAmount &&
          shippingAmount == other.shippingAmount &&
          totalAmount == other.totalAmount &&
          currency == other.currency &&
          customerNameSnapshot == other.customerNameSnapshot &&
          customerPhoneSnapshot == other.customerPhoneSnapshot &&
          customerAddressSnapshot == other.customerAddressSnapshot &&
          createdAt == other.createdAt &&
          updatedAt == other.updatedAt &&
          approvedAt == other.approvedAt &&
          completedAt == other.completedAt &&
          rejectedAt == other.rejectedAt &&
          cancelledAt == other.cancelledAt &&
          rejectionReason == other.rejectionReason &&
          cancellationReason == other.cancellationReason &&
          createdBy == other.createdBy &&
          updatedBy == other.updatedBy &&
          _listEquals(items, other.items);

  @override
  int get hashCode => Object.hash(
        id,
        userId,
        orderNumber,
        idempotencyKey,
        status,
        subtotal,
        discountAmount,
        shippingAmount,
        totalAmount,
        currency,
        customerNameSnapshot,
        customerPhoneSnapshot,
        customerAddressSnapshot,
        createdAt,
        updatedAt,
        approvedAt,
        completedAt,
        rejectedAt,
        cancelledAt,
        rejectionReason,
      );

  static bool _listEquals(List<OrderItemModel> a, List<OrderItemModel> b) {
    if (a.length != b.length) return false;
    for (var i = 0; i < a.length; i++) {
      if (a[i] != b[i]) return false;
    }
    return true;
  }

  @override
  String toString() {
    return 'OrderModel('
        'id: $id, '
        'orderNumber: $orderNumber, '
        'status: ${status.name}, '
        'totalAmount: $totalAmount $currency, '
        'itemsCount: ${items.length})';
  }
}
