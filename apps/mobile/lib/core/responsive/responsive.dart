import 'package:flutter/material.dart';

class AppBreakpoints {
  AppBreakpoints._();

  static const double compact = 600;
  static const double medium = 840;
  static const double expanded = 1200;
}

enum DeviceType {
  phone,
  tablet,
  desktop,
}

class Responsive {
  Responsive._();

  static DeviceType deviceType(BuildContext context) {
    final width = MediaQuery.sizeOf(context).width;

    if (width < AppBreakpoints.compact) {
      return DeviceType.phone;
    }

    if (width < AppBreakpoints.expanded) {
      return DeviceType.tablet;
    }

    return DeviceType.desktop;
  }

  static bool isPhone(BuildContext context) {
    return deviceType(context) == DeviceType.phone;
  }

  static bool isTablet(BuildContext context) {
    return deviceType(context) == DeviceType.tablet;
  }

  static bool isDesktop(BuildContext context) {
    return deviceType(context) == DeviceType.desktop;
  }
}

class ResponsiveBuilder extends StatelessWidget {
  const ResponsiveBuilder({
    super.key,
    required this.child,
  });

  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: child,
    );
  }
}
