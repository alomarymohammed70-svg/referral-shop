import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/catalog/data/models/product_model.dart';

void main() {
  group('ProductModel Unit Tests', () {
    final validProductJson = {
      'id': 'prod-001',
      'name': 'عسل سدر يمني دوعني فاخر',
      'description': 'عسل طبيعي أصلي نخب أول من جبال دوعن بحضرموت.',
      'availabilityStatus': 'available',
      'status': 'active',
      'createdBy': 'user-admin-1',
      'updatedBy': 'user-admin-1',
      'createdAt': '2026-11-20T10:00:00.000Z',
      'updatedAt': '2026-11-24T12:00:00.000Z',
      'images': [
        {
          'id': 'img-1',
          'productId': 'prod-001',
          'storageKey': 'products/honey-1.jpg',
          'isPrimary': true,
          'sortOrder': 0,
          'createdAt': '2026-11-20T10:05:00.000Z',
        },
        {
          'id': 'img-2',
          'productId': 'prod-001',
          'storageKey': 'products/honey-2.jpg',
          'isPrimary': false,
          'sortOrder': 1,
          'createdAt': '2026-11-20T10:06:00.000Z',
        },
      ],
      'currentPrice': {
        'id': 'price-1',
        'productId': 'prod-001',
        'amount': '35000.00',
        'currency': 'YER',
        'validFrom': '2026-11-20T10:00:00.000Z',
        'validTo': null,
        'createdBy': 'user-admin-1',
        'createdAt': '2026-11-20T10:00:00.000Z',
      },
    };

    test('1. fromJson parses valid complete product response', () {
      final product = ProductModel.fromJson(validProductJson);

      expect(product.id, equals('prod-001'));
      expect(product.name, equals('عسل سدر يمني دوعني فاخر'));
      expect(product.description, equals('عسل طبيعي أصلي نخب أول من جبال دوعن بحضرموت.'));
      expect(product.availabilityStatus, equals('available'));
      expect(product.isAvailable, isTrue);
      expect(product.status, equals('active'));
      expect(product.createdBy, equals('user-admin-1'));
      expect(product.updatedBy, equals('user-admin-1'));
      expect(product.images.length, equals(2));
      expect(product.images[0].storageKey, equals('products/honey-1.jpg'));
      expect(product.images[0].isPrimary, isTrue);
      expect(product.currentPrice, isNotNull);
      expect(product.currentPrice!.amount, equals('35000.00'));
      expect(product.currentPrice!.currency, equals('YER'));
      expect(product.currentPrice!.validTo, isNull);
      expect(product.formattedPrice, equals('35000.00 YER'));
    });

    test('2. fromJson handles missing optional fields gracefully', () {
      final minimalJson = {
        'id': 'prod-002',
        'name': 'بن يمني مطري',
        'description': null,
        'availabilityStatus': 'unavailable',
        'status': 'paused',
        'createdBy': 'user-admin-2',
        'updatedBy': 'user-admin-2',
        'createdAt': '2026-11-21T08:00:00.000Z',
        'updatedAt': '2026-11-21T08:00:00.000Z',
        'images': null,
        'currentPrice': null,
      };

      final product = ProductModel.fromJson(minimalJson);

      expect(product.id, equals('prod-002'));
      expect(product.name, equals('بن يمني مطري'));
      expect(product.description, isNull);
      expect(product.availabilityStatus, equals('unavailable'));
      expect(product.isAvailable, isFalse);
      expect(product.images, isEmpty);
      expect(product.primaryImage, isNull);
      expect(product.currentPrice, isNull);
      expect(product.formattedPrice, isNull);
    });

    test('3. primaryImage returns the image flagged as isPrimary or first image', () {
      final withPrimary = ProductModel.fromJson(validProductJson);
      expect(withPrimary.primaryImage?.storageKey, equals('products/honey-1.jpg'));

      // If no image is marked as primary, falls back to first image
      final fallbackJson = Map<String, dynamic>.from(validProductJson);
      fallbackJson['images'] = [
        {
          'id': 'img-fallback',
          'productId': 'prod-001',
          'storageKey': 'products/fallback.jpg',
          'isPrimary': false,
          'sortOrder': 0,
        },
      ];

      final withFallback = ProductModel.fromJson(fallbackJson);
      expect(withFallback.primaryImage?.storageKey, equals('products/fallback.jpg'));
    });

    test('4. financial values preserve exact precision without floating-point errors', () {
      final highPrecisionJson = Map<String, dynamic>.from(validProductJson);
      highPrecisionJson['currentPrice'] = {
        'id': 'price-prec',
        'productId': 'prod-001',
        'amount': '12345678.90125',
        'currency': 'YER',
        'validFrom': '2026-11-20T10:00:00.000Z',
        'createdBy': 'admin',
        'createdAt': '2026-11-20T10:00:00.000Z',
      };

      final product = ProductModel.fromJson(highPrecisionJson);

      // Verify exact string equality - zero precision loss
      expect(product.currentPrice?.amount, equals('12345678.90125'));
      expect(product.formattedPrice, equals('12345678.90125 YER'));
    });

    test('5. toJson serializes all fields back to Map accurately', () {
      final product = ProductModel.fromJson(validProductJson);
      final json = product.toJson();

      expect(json['id'], equals('prod-001'));
      expect(json['name'], equals('عسل سدر يمني دوعني فاخر'));
      expect(json['images'], isA<List>());
      expect((json['images'] as List).length, equals(2));
      expect(json['currentPrice'], isA<Map<String, dynamic>>());
      expect(json['currentPrice']['amount'], equals('35000.00'));
    });

    test('6. equality and hashCode match identical instances', () {
      final p1 = ProductModel.fromJson(validProductJson);
      final p2 = ProductModel.fromJson(validProductJson);

      expect(p1, equals(p2));
      expect(p1.hashCode, equals(p2.hashCode));
    });
  });
}
