import 'product_image_model.dart';
import 'product_price_model.dart';

export 'product_image_model.dart';
export 'product_price_model.dart';

/// Represents a product from the Referral Shop Catalog as returned by the Backend API.
///
/// Strictly matches the backend contract (`ProductDetails`):
/// - [id]: unique product UUID
/// - [name]: product display name
/// - [description]: nullable description
/// - [availabilityStatus]: 'available' | 'unavailable'
/// - [status]: 'active' | 'paused' | 'archived'
/// - [images]: ordered list of product images
/// - [currentPrice]: nullable current active price version
class ProductModel {
  final String id;
  final String name;
  final String? description;
  final String availabilityStatus;
  final String status;
  final String createdBy;
  final String updatedBy;
  final DateTime createdAt;
  final DateTime updatedAt;
  final List<ProductImageModel> images;
  final ProductPriceModel? currentPrice;

  const ProductModel({
    required this.id,
    required this.name,
    this.description,
    required this.availabilityStatus,
    required this.status,
    required this.createdBy,
    required this.updatedBy,
    required this.createdAt,
    required this.updatedAt,
    this.images = const <ProductImageModel>[],
    this.currentPrice,
  });

  /// Factory constructor for parsing the backend JSON response safely.
  factory ProductModel.fromJson(Map<String, dynamic> json) {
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
      parsedUpdatedAt = DateTime.tryParse(rawUpdatedAt) ?? DateTime.now();
    } else {
      parsedUpdatedAt = DateTime.now();
    }

    final rawImages = json['images'];
    final List<ProductImageModel> parsedImages;
    if (rawImages is List) {
      parsedImages = rawImages
          .whereType<Map<String, dynamic>>()
          .map(ProductImageModel.fromJson)
          .toList();
    } else {
      parsedImages = const <ProductImageModel>[];
    }

    final rawPrice = json['currentPrice'];
    final ProductPriceModel? parsedPrice =
        rawPrice is Map<String, dynamic> ? ProductPriceModel.fromJson(rawPrice) : null;

    return ProductModel(
      id: json['id'] as String? ?? '',
      name: json['name'] as String? ?? '',
      description: json['description'] as String?,
      availabilityStatus: json['availabilityStatus'] as String? ?? 'available',
      status: json['status'] as String? ?? 'active',
      createdBy: json['createdBy'] as String? ?? '',
      updatedBy: json['updatedBy'] as String? ?? '',
      createdAt: parsedCreatedAt,
      updatedAt: parsedUpdatedAt,
      images: parsedImages,
      currentPrice: parsedPrice,
    );
  }

  /// Converts the [ProductModel] back to JSON.
  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'name': name,
      'description': description,
      'availabilityStatus': availabilityStatus,
      'status': status,
      'createdBy': createdBy,
      'updatedBy': updatedBy,
      'createdAt': createdAt.toIso8601String(),
      'updatedAt': updatedAt.toIso8601String(),
      'images': images.map((i) => i.toJson()).toList(),
      'currentPrice': currentPrice?.toJson(),
    };
  }

  /// Whether the product is currently available for purchase.
  bool get isAvailable => availabilityStatus == 'available';

  /// Primary image for the product, falling back to the first available image.
  ProductImageModel? get primaryImage =>
      images.where((img) => img.isPrimary).firstOrNull ?? images.firstOrNull;

  /// Formatted display price with currency if price is present.
  String? get formattedPrice =>
      currentPrice != null ? '${currentPrice!.amount} ${currentPrice!.currency}' : null;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is ProductModel &&
          runtimeType == other.runtimeType &&
          id == other.id &&
          name == other.name &&
          description == other.description &&
          availabilityStatus == other.availabilityStatus &&
          status == other.status &&
          createdBy == other.createdBy &&
          updatedBy == other.updatedBy &&
          createdAt == other.createdAt &&
          updatedAt == other.updatedAt &&
          currentPrice == other.currentPrice;

  @override
  int get hashCode =>
      id.hashCode ^
      name.hashCode ^
      description.hashCode ^
      availabilityStatus.hashCode ^
      status.hashCode ^
      createdBy.hashCode ^
      updatedBy.hashCode ^
      createdAt.hashCode ^
      updatedAt.hashCode ^
      currentPrice.hashCode;
}
