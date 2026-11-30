import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/network/api_endpoints.dart';
import 'package:mobile/features/catalog/data/models/product_image_model.dart';

void main() {
  group('Phase 12-A Release Config & Product Image URL', () {
    test('rejects empty, HTTP, localhost, and LAN URLs in release mode', () {
      expect(
        () => ApiEndpoints.resolveDefaultBaseUrl(configuredUrl: '', releaseMode: true),
        throwsStateError,
      );
      expect(
        () => ApiEndpoints.resolveDefaultBaseUrl(
          configuredUrl: 'http://api.referralshop.com',
          releaseMode: true,
        ),
        throwsStateError,
      );
      expect(
        () => ApiEndpoints.resolveDefaultBaseUrl(
          configuredUrl: 'https://localhost:4000',
          releaseMode: true,
        ),
        throwsStateError,
      );
      expect(
        () => ApiEndpoints.resolveDefaultBaseUrl(
          configuredUrl: 'https://192.168.0.101:4000',
          releaseMode: true,
        ),
        throwsStateError,
      );
      expect(
        ApiEndpoints.resolveDefaultBaseUrl(
          configuredUrl: 'https://api.referralshop.com/',
          releaseMode: true,
        ),
        equals('https://api.referralshop.com'),
      );
    });

    test('resolves ProductImageModel url before storageKey and ignores relative keys', () {
      final withUrl = ProductImageModel.fromJson({
        'id': 'img-1',
        'productId': 'prod-1',
        'storageKey': 'products/prod-1/a.jpg',
        'url': 'https://cdn.referralshop.com/products/prod-1/a.jpg',
        'isPrimary': true,
        'sortOrder': 0,
        'createdAt': '2026-11-30T10:00:00Z',
      });
      expect(
        withUrl.resolvedImageUrl,
        equals('https://cdn.referralshop.com/products/prod-1/a.jpg'),
      );

      final relativeOnly = ProductImageModel.fromJson({
        'id': 'img-2',
        'productId': 'prod-1',
        'storageKey': 'products/prod-1/b.jpg',
        'isPrimary': false,
        'sortOrder': 1,
        'createdAt': '2026-11-30T10:00:00Z',
      });
      expect(relativeOnly.resolvedImageUrl, isNull);

      final fullKeyFallback = ProductImageModel.fromJson({
        'id': 'img-3',
        'productId': 'prod-1',
        'storageKey': 'https://cdn.referralshop.com/products/prod-1/c.jpg',
        'isPrimary': false,
        'sortOrder': 2,
        'createdAt': '2026-11-30T10:00:00Z',
      });
      expect(
        fullKeyFallback.resolvedImageUrl,
        equals('https://cdn.referralshop.com/products/prod-1/c.jpg'),
      );
    });
  });
}
