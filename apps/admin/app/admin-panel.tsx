'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  ALL_ROLES,
  API_BASE,
  AuthError,
  CurrentUser,
  ROLE_LABELS,
  canAccessSection,
  formatRoleLabels,
  getCurrentUser,
  hasAdminRole,
  hasProductRole,
  hasAdjustmentViewRole,
  hasAdjustmentCreateRole,
  hasAdjustmentMutateRole,
  hasRoleManageRole,
  hasWithdrawalManageRole,
  logoutAdmin,
} from './auth';

type Section =
  | 'dashboard'
  | 'users'
  | 'orders'
  | 'products'
  | 'commissions'
  | 'wallets'
  | 'ledger-adjustments'
  | 'withdrawals'
  | 'audit'
  | 'notifications';

export async function api(path: string, init?: RequestInit) {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: 'include',
    headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
  });
  if (!response.ok) {
    if (response.status === 401) {
      throw new AuthError(401, 'انتهت الجلسة أو يجب تسجيل الدخول للمتابعة');
    }
    if (response.status === 403) {
      throw new AuthError(403, 'غير مصرح لك بتنفيذ هذه العملية (صلاحيات غير كافية)');
    }
    let message = `HTTP ${response.status}`;
    try {
      const errJson = await response.json();
      if (errJson?.message) {
        message = Array.isArray(errJson.message) ? errJson.message.join('، ') : String(errJson.message);
      }
    } catch {
      const text = await response.text().catch(() => '');
      if (text) message = text;
    }
    throw new Error(message);
  }
  return response.json();
}

export function buildAdminSectionPath(
  target: Section,
  query: string,
  limit: number,
  offset: number,
  auditFilters?: { action?: string; entity?: string },
): string {
  if (target === 'dashboard') return '/admin/dashboard';
  const safeLimit = Math.min(Math.max(Math.floor(limit), 1), 100);
  const safeOffset = Math.max(Math.floor(offset), 0);
  const params = new URLSearchParams({
    limit: String(safeLimit),
    offset: String(safeOffset),
  });
  if (target === 'users' && query.trim()) {
    params.set('search', query.trim());
  }
  if (target === 'audit') {
    if (auditFilters?.action?.trim()) params.set('action', auditFilters.action.trim());
    if (auditFilters?.entity?.trim()) params.set('entity', auditFilters.entity.trim());
  }
  return `/admin/${target}?${params.toString()}`;
}

export default function AdminPanel({
  initialSection = 'dashboard',
  initialUser = null,
  initialAuthStatus,
}: {
  initialSection?: Section;
  initialUser?: CurrentUser | null;
  initialAuthStatus?: 'checking' | 'authenticated' | 'unauthenticated' | 'forbidden' | 'error';
}) {
  const [authStatus, setAuthStatus] = useState<
    'checking' | 'authenticated' | 'unauthenticated' | 'forbidden' | 'error'
  >(
    initialAuthStatus ?? (initialUser ? (hasAdminRole(initialUser.roles) ? 'authenticated' : 'forbidden') : 'checking'),
  );
  const [authError, setAuthError] = useState('');
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(initialUser);
  const [section, setSection] = useState<Section>(initialSection);
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [showCreateProduct, setShowCreateProduct] = useState(false);
  const [showCreateAdjustment, setShowCreateAdjustment] = useState(false);
  const [selectedWithdrawal, setSelectedWithdrawal] = useState<any | null>(null);
  const [selectedUser, setSelectedUser] = useState<any | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<any | null>(null);
  const [selectedOrder, setSelectedOrder] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [auditActionFilter, setAuditActionFilter] = useState('');
  const [auditEntityFilter, setAuditEntityFilter] = useState('');
  const [pageLimit, setPageLimit] = useState(20);
  const [pageOffset, setPageOffset] = useState(0);
  const pendingTransferKeysRef = useRef(new WithdrawalTransferIdempotencyStore());
  const requestSeqRef = useRef(0);
  const inFlightRequestRef = useRef<string | null>(null);
  const sections: { id: Section; label: string; path: string }[] = [
    { id: 'dashboard', label: 'نظرة عامة', path: '/dashboard' },
    { id: 'users', label: 'المستخدمون', path: '/users' },
    { id: 'products', label: 'المنتجات', path: '/products' },
    { id: 'orders', label: 'الطلبات', path: '/orders' },
    { id: 'commissions', label: 'العمولات', path: '/commissions' },
    { id: 'wallets', label: 'المحافظ والـ Ledger', path: '/wallets' },
    { id: 'ledger-adjustments', label: 'تسويات الأستاذ العام', path: '/ledger-adjustments' },
    { id: 'withdrawals', label: 'السحوبات', path: '/withdrawals' },
    { id: 'audit', label: 'سجل التدقيق', path: '/audit' },
    { id: 'notifications', label: 'التنبيهات', path: '/notifications' },
  ];

  async function runAuthCheck(isActive: () => boolean = () => true) {
    setAuthStatus('checking');
    setAuthError('');
    try {
      const user = await getCurrentUser();
      if (!isActive()) return;
      if (!user) {
        setAuthStatus('unauthenticated');
        return;
      }
      if (!hasAdminRole(user.roles)) {
        setCurrentUser(user);
        setAuthStatus('forbidden');
        return;
      }
      setCurrentUser(user);
      setAuthStatus('authenticated');
    } catch (err: unknown) {
      if (!isActive()) return;
      if (err instanceof AuthError && err.statusCode === 403) {
        setAuthStatus('forbidden');
        return;
      }
      if (err instanceof AuthError && err.statusCode === 401) {
        setAuthStatus('unauthenticated');
        return;
      }
      setAuthError(
        err instanceof Error ? err.message : 'تعذر الاتصال بالخادم للتحقق من الجلسة',
      );
      setAuthStatus('error');
    }
  }

  useEffect(() => {
    if (initialAuthStatus) return;
    let active = true;
    void runAuthCheck(() => active);
    return () => {
      active = false;
    };
  }, [initialAuthStatus]);

  useEffect(() => {
    if (authStatus === 'authenticated') {
      setPageOffset(0);
      setSelectedUser(null);
      setSelectedProduct(null);
      setSelectedOrder(null);
      void load(
        section,
        section === 'users' ? search : '',
        0,
        pageLimit,
        section === 'audit' ? { action: auditActionFilter, entity: auditEntityFilter } : undefined,
      );
    }
  }, [section, authStatus]);

  async function load(
    target: Section,
    query = search,
    offset = pageOffset,
    limit = pageLimit,
    auditFilters?: { action?: string; entity?: string },
  ) {
    const resolvedAuditFilters =
      target === 'audit'
        ? (auditFilters ?? { action: auditActionFilter, entity: auditEntityFilter })
        : undefined;
    const path = buildAdminSectionPath(target, query, limit, offset, resolvedAuditFilters);
    if (inFlightRequestRef.current === path) return;
    inFlightRequestRef.current = path;
    const seq = ++requestSeqRef.current;
    setLoading(true);
    setError('');
    setSuccessMessage('');
    try {
      const response = await api(path);
      if (seq !== requestSeqRef.current) return;
      setData(response);
      setPageOffset(Math.max(Math.floor(offset), 0));
      setPageLimit(Math.min(Math.max(Math.floor(limit), 1), 100));
    } catch (e: unknown) {
      if (seq !== requestSeqRef.current) return;
      if (e instanceof AuthError && e.statusCode === 401) {
        setAuthStatus('unauthenticated');
        setCurrentUser(null);
        setError('انتهت الجلسة أو يجب تسجيل الدخول للمتابعة');
        return;
      }
      if (e instanceof AuthError && e.statusCode === 403) {
        setError('غير مصرح لك بالوصول لهذا القسم (صلاحيات غير كافية)');
        return;
      }
      setError(e instanceof Error ? e.message : 'تعذر تحميل البيانات');
    } finally {
      if (inFlightRequestRef.current === path) {
        inFlightRequestRef.current = null;
      }
      if (seq === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }

  async function updateUser(id: string, status: 'active' | 'suspended') {
    if (actionLoadingId) return;
    const reason =
      typeof window !== 'undefined' && typeof window.prompt === 'function'
        ? window.prompt(status === 'active' ? 'سبب التفعيل (5 أحرف على الأقل):' : 'سبب التعطيل (5 أحرف على الأقل):')
        : null;
    if (reason === null) return;
    if (reason.trim().length < 5) {
      setError('سبب تعديل حالة المستخدم إلزامي ويجب ألا يقل عن 5 أحرف');
      return;
    }
    setActionLoadingId(id);
    setError('');
    setSuccessMessage('');
    try {
      await api(`/admin/users/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status, reason: reason.trim() }),
      });
      setSuccessMessage(status === 'active' ? 'تم تفعيل المستخدم بنجاح' : 'تم تعطيل المستخدم بنجاح');
      await load('users', search, pageOffset, pageLimit);
    } catch (e: unknown) {
      if (e instanceof AuthError && e.statusCode === 401) {
        setAuthStatus('unauthenticated');
        setCurrentUser(null);
        setError('انتهت الجلسة أو يجب تسجيل الدخول للمتابعة');
        return;
      }
      if (e instanceof AuthError && e.statusCode === 403) {
        setError('غير مصرح لك بتعديل حالة المستخدم (صلاحيات غير كافية)');
        return;
      }
      setError(e instanceof Error ? e.message : 'تعذر تنفيذ العملية');
    } finally {
      setActionLoadingId(null);
    }
  }

  async function loadUserDetails(userId: string) {
    if (actionLoadingId) return;
    setActionLoadingId(userId);
    setError('');
    try {
      const profile = await api(`/admin/users/${userId}`);
      setSelectedUser(profile);
    } catch (e: unknown) {
      if (e instanceof AuthError && e.statusCode === 401) {
        setAuthStatus('unauthenticated');
        setCurrentUser(null);
        setError('انتهت الجلسة أو يجب تسجيل الدخول للمتابعة');
        return;
      }
      setError(e instanceof Error ? e.message : 'تعذر تحميل تفاصيل المستخدم');
    } finally {
      setActionLoadingId(null);
    }
  }

  async function handleAssignRole(userId: string, role: string) {
    if (actionLoadingId) return;
    if (!(ALL_ROLES as readonly string[]).includes(role)) {
      setError('الدور المحدد غير صالح');
      return;
    }
    if (
      typeof window !== 'undefined' &&
      typeof window.confirm === 'function' &&
      !window.confirm(`هل أنت متأكد من منح الدور "${ROLE_LABELS[role] ?? role}" لهذا المستخدم؟`)
    ) {
      return;
    }
    setActionLoadingId(userId);
    setError('');
    setSuccessMessage('');
    try {
      await api(`/admin/users/${userId}/roles`, {
        method: 'POST',
        body: JSON.stringify({ role }),
      });
      setSuccessMessage(`تم منح الدور "${ROLE_LABELS[role] ?? role}" بنجاح`);
      const [profile] = await Promise.all([
        api(`/admin/users/${userId}`),
        load('users', search, pageOffset, pageLimit),
      ]);
      setSelectedUser(profile);
    } catch (e: unknown) {
      if (e instanceof AuthError && e.statusCode === 401) {
        setAuthStatus('unauthenticated');
        setCurrentUser(null);
        setError('انتهت الجلسة أو يجب تسجيل الدخول للمتابعة');
        return;
      }
      setError(e instanceof Error ? e.message : 'تعذر منح الدور');
    } finally {
      setActionLoadingId(null);
    }
  }

  async function handleRemoveRole(userId: string, role: string) {
    if (actionLoadingId) return;
    if (
      typeof window !== 'undefined' &&
      typeof window.confirm === 'function' &&
      !window.confirm(`هل أنت متأكد من إزالة الدور "${ROLE_LABELS[role] ?? role}" من هذا المستخدم؟`)
    ) {
      return;
    }
    setActionLoadingId(userId);
    setError('');
    setSuccessMessage('');
    try {
      await api(`/admin/users/${userId}/roles/${encodeURIComponent(role)}`, {
        method: 'DELETE',
      });
      setSuccessMessage(`تمت إزالة الدور "${ROLE_LABELS[role] ?? role}" بنجاح`);
      const [profile] = await Promise.all([
        api(`/admin/users/${userId}`),
        load('users', search, pageOffset, pageLimit),
      ]);
      setSelectedUser(profile);
    } catch (e: unknown) {
      if (e instanceof AuthError && e.statusCode === 401) {
        setAuthStatus('unauthenticated');
        setCurrentUser(null);
        setError('انتهت الجلسة أو يجب تسجيل الدخول للمتابعة');
        return;
      }
      setError(e instanceof Error ? e.message : 'تعذر إزالة الدور');
    } finally {
      setActionLoadingId(null);
    }
  }

  async function markRead(id: string) {
    if (actionLoadingId) return;
    setActionLoadingId(id);
    setError('');
    try {
      await api(`/admin/notifications/${id}/read`, { method: 'POST' });
      await load('notifications', '', pageOffset, pageLimit);
    } catch (e: unknown) {
      if (e instanceof AuthError && e.statusCode === 401) {
        setAuthStatus('unauthenticated');
        setCurrentUser(null);
        setError('انتهت الجلسة أو يجب تسجيل الدخول للمتابعة');
        return;
      }
      setError(e instanceof Error ? e.message : 'تعذر تحديث التنبيه');
    } finally {
      setActionLoadingId(null);
    }
  }

  async function markAllRead() {
    if (actionLoadingId) return;
    setActionLoadingId('notifications-read-all');
    setError('');
    setSuccessMessage('');
    try {
      await api('/admin/notifications/read-all', { method: 'POST' });
      setSuccessMessage('تم تحديد جميع التنبيهات كمقروءة');
      await load('notifications', '', pageOffset, pageLimit);
    } catch (e: unknown) {
      if (e instanceof AuthError && e.statusCode === 401) {
        setAuthStatus('unauthenticated');
        setCurrentUser(null);
        setError('انتهت الجلسة أو يجب تسجيل الدخول للمتابعة');
        return;
      }
      setError(e instanceof Error ? e.message : 'تعذر تحديث التنبيهات');
    } finally {
      setActionLoadingId(null);
    }
  }

  async function handleOrderAction(
    id: string,
    action: 'approve' | 'reject' | 'complete' | 'cancel',
    providedReason?: string,
  ) {
    if (actionLoadingId) return;

    let reason = providedReason;
    if (action === 'reject' || action === 'cancel') {
      if (reason === undefined) {
        const promptMsg =
          action === 'reject'
            ? 'يرجى إدخال سبب الرفض (إلزامي):'
            : 'يرجى إدخال سبب الإلغاء (إلزامي):';
        const input =
          typeof window !== 'undefined' && typeof window.prompt === 'function'
            ? window.prompt(promptMsg)
            : null;
        if (!input || !input.trim()) {
          setError(
            action === 'reject'
              ? 'سبب الرفض إلزامي لإتمام العملية'
              : 'سبب الإلغاء إلزامي لإتمام العملية',
          );
          return;
        }
        reason = input.trim();
      } else if (!reason.trim()) {
        setError(
          action === 'reject'
            ? 'سبب الرفض إلزامي لإتمام العملية'
            : 'سبب الإلغاء إلزامي لإتمام العملية',
        );
        return;
      }
    }

    const storeKey = `order:${id}:${action}`;
    const idempotencyKey = pendingTransferKeysRef.current.getOrCreateKey(
      storeKey,
      reason ?? '',
    );

    setActionLoadingId(id);
    setError('');
    setSuccessMessage('');

    try {
      const res = await executeOrderLifecycleAction(
        id,
        action,
        reason,
        api,
        idempotencyKey,
      );
      pendingTransferKeysRef.current.clear(storeKey);
      setSuccessMessage(res.message);
      await load('orders', '', pageOffset, pageLimit);
    } catch (e: unknown) {
      if (e instanceof AuthError && e.statusCode === 401) {
        setAuthStatus('unauthenticated');
        setCurrentUser(null);
        setError('انتهت الجلسة أو يجب تسجيل الدخول للمتابعة');
        return;
      }
      if (e instanceof AuthError && e.statusCode === 403) {
        setError('غير مصرح لك بتنفيذ هذا الإجراء (صلاحيات غير كافية)');
        return;
      }
      setError(e instanceof Error ? e.message : 'تعذر تنفيذ الإجراء على الطلب');
    } finally {
      setActionLoadingId(null);
    }
  }

  async function handleWithdrawalAction(
    id: string,
    action: 'approve' | 'reject' | 'confirm-transfer' | 'fail',
    providedPayload?: {
      reason?: string;
      transferReference?: string;
      idempotencyKey?: string;
    },
  ) {
    if (actionLoadingId) return;

    let payload = providedPayload;

    if (action === 'reject') {
      if (!payload?.reason) {
        const input =
          typeof window !== 'undefined' && typeof window.prompt === 'function'
            ? window.prompt('يرجى إدخال سبب رفض السحب (إلزامي):')
            : null;
        if (!input || !input.trim()) {
          setError('سبب الرفض إلزامي لإتمام العملية');
          return;
        }
        payload = { ...payload, reason: input.trim() };
      } else if (!payload.reason.trim()) {
        setError('سبب الرفض إلزامي لإتمام العملية');
        return;
      }
    }

    if (action === 'fail') {
      if (!payload?.reason) {
        const input =
          typeof window !== 'undefined' && typeof window.prompt === 'function'
            ? window.prompt('يرجى إدخال سبب فشل التحويل (5 أحرف على الأقل):')
            : null;
        if (input === null) return;
        if (!input.trim() || input.trim().length < 5) {
          setError('سبب فشل التحويل إلزامي ويجب ألا يقل عن 5 أحرف');
          return;
        }
        payload = { ...payload, reason: input.trim() };
      } else if (payload.reason.trim().length < 5) {
        setError('سبب فشل التحويل إلزامي ويجب ألا يقل عن 5 أحرف');
        return;
      }
      if (
        typeof window !== 'undefined' &&
        typeof window.confirm === 'function' &&
        !window.confirm('هل أنت متأكد من تسجيل فشل التحويل وإرجاع الرصيد إلى محفظة المستخدم؟')
      ) {
        return;
      }
      const key =
        payload.idempotencyKey?.trim() ||
        pendingTransferKeysRef.current.getOrCreateKey(`${id}:fail`, payload.reason);
      payload = { ...payload, idempotencyKey: key };
    }

    if (action === 'confirm-transfer') {
      if (payload?.transferReference === undefined) {
        const input =
          typeof window !== 'undefined' && typeof window.prompt === 'function'
            ? window.prompt(
                'أدخل مرجع/رقم إشعار التحويل البنكي (اختياري، اضغط موافق للإرسال أو إلغاء للتراجع):',
              )
            : null;
        if (input === null) {
          return;
        }
        payload = { ...payload, transferReference: input.trim() };
      }
      const key =
        payload.idempotencyKey?.trim() ||
        pendingTransferKeysRef.current.getOrCreateKey(
          id,
          payload.transferReference,
        );
      payload = { ...payload, idempotencyKey: key };
    }

    if (action === 'approve' || action === 'reject') {
      const key =
        payload?.idempotencyKey?.trim() ||
        pendingTransferKeysRef.current.getOrCreateKey(
          `${id}:${action}`,
          payload?.reason ?? '',
        );
      payload = { ...payload, idempotencyKey: key };
    }

    setActionLoadingId(id);
    setError('');
    setSuccessMessage('');

    try {
      const res = await executeWithdrawalLifecycleAction(id, action, payload, api);
      if (action === 'confirm-transfer') {
        pendingTransferKeysRef.current.clear(id);
      } else if (action === 'fail' || action === 'approve' || action === 'reject') {
        pendingTransferKeysRef.current.clear(`${id}:${action}`);
      }
      setSuccessMessage(res.message);
      setSelectedWithdrawal(null);
      await load('withdrawals', '', pageOffset, pageLimit);
    } catch (e: unknown) {
      if (e instanceof AuthError && e.statusCode === 401) {
        setAuthStatus('unauthenticated');
        setCurrentUser(null);
        setError('انتهت الجلسة أو يجب تسجيل الدخول للمتابعة');
        return;
      }
      if (e instanceof AuthError && e.statusCode === 403) {
        setError('غير مصرح لك بتنفيذ هذا الإجراء (يتطلب دور موظف مالي أو مدير)');
        return;
      }
      setError(e instanceof Error ? e.message : 'تعذر تنفيذ الإجراء على السحب');
    } finally {
      setActionLoadingId(null);
    }
  }

  async function handleProductAction(
    id: string,
    action: 'edit' | 'price' | 'toggle-availability' | 'toggle-status' | 'archive',
    productRecord?: any,
  ) {
    if (actionLoadingId) return;

    if (action === 'archive') {
      if (
        typeof window !== 'undefined' &&
        typeof window.confirm === 'function' &&
        !window.confirm('هل أنت متأكد من أرشفة هذا المنتج؟ لن يمكن تعديله أو إتاحته بعد الأرشفة.')
      ) {
        return;
      }
    }

    setActionLoadingId(id);
    setError('');
    setSuccessMessage('');

    try {
      if (action === 'edit') {
        const newName =
          typeof window !== 'undefined' && typeof window.prompt === 'function'
            ? window.prompt('تعديل اسم المنتج:', productRecord?.name ?? '')
            : null;
        if (newName === null) {
          setActionLoadingId(null);
          return;
        }
        if (!newName.trim()) {
          setError('اسم المنتج إلزامي');
          setActionLoadingId(null);
          return;
        }
        const newDesc =
          typeof window !== 'undefined' && typeof window.prompt === 'function'
            ? window.prompt('تعديل الوصف:', productRecord?.description ?? '')
            : null;
        const res = await updateProductAction(
          id,
          {
            name: newName.trim(),
            description: newDesc !== null ? newDesc.trim() || undefined : undefined,
          },
          api,
        );
        setSuccessMessage(res.message);
      } else if (action === 'price') {
        const currentAmount = productRecord?.currentPrice?.amount ?? '';
        const input =
          typeof window !== 'undefined' && typeof window.prompt === 'function'
            ? window.prompt('أدخل السعر الجديد بالريال اليمني (YER):', currentAmount)
            : null;
        if (input === null) {
          setActionLoadingId(null);
          return;
        }
        const res = await updateProductPriceAction(id, input, api);
        setSuccessMessage(res.message);
      } else if (action === 'toggle-availability') {
        const res = await toggleProductAvailabilityAction(
          id,
          productRecord?.availabilityStatus ?? 'available',
          api,
        );
        setSuccessMessage(res.message);
      } else if (action === 'toggle-status') {
        const res = await toggleProductStatusAction(
          id,
          productRecord?.status ?? 'active',
          api,
        );
        setSuccessMessage(res.message);
      } else if (action === 'archive') {
        const res = await archiveProductAction(id, api);
        setSuccessMessage(res.message);
      }
      await load('products', search, pageOffset, pageLimit);
    } catch (e: unknown) {
      if (e instanceof AuthError && e.statusCode === 401) {
        setAuthStatus('unauthenticated');
        setCurrentUser(null);
        setError('انتهت الجلسة أو يجب تسجيل الدخول للمتابعة');
        return;
      }
      if (e instanceof AuthError && e.statusCode === 403) {
        setError('غير مصرح لك بتعديل المنتجات (يتطلب دور مدير المنتجات أو مدير النظام)');
        return;
      }
      setError(e instanceof Error ? e.message : 'تعذر تنفيذ الإجراء على المنتج');
    } finally {
      setActionLoadingId(null);
    }
  }

  async function refreshSelectedProduct(productId: string) {
    const res = await api(buildAdminSectionPath('products', '', pageLimit, pageOffset));
    setData(res);
    const list: any[] = Array.isArray(res) ? res : (res?.items ?? []);
    const updated = list.find((p) => p.id === productId) ?? null;
    setSelectedProduct(updated);
  }

  async function handleUploadProductImage(productId: string, file: File, isPrimary: boolean) {
    if (actionLoadingId) return;
    setActionLoadingId(productId);
    setError('');
    setSuccessMessage('');
    try {
      const res = await uploadProductImageAction(productId, file, isPrimary);
      setSuccessMessage(res.message);
      await refreshSelectedProduct(productId);
    } catch (e: unknown) {
      if (e instanceof AuthError && e.statusCode === 401) {
        setAuthStatus('unauthenticated');
        setCurrentUser(null);
        setError('انتهت الجلسة أو يجب تسجيل الدخول للمتابعة');
        return;
      }
      setError(e instanceof Error ? e.message : 'تعذر رفع الصورة');
    } finally {
      setActionLoadingId(null);
    }
  }

  async function handleSetPrimaryImage(productId: string, imageId: string) {
    if (actionLoadingId) return;
    setActionLoadingId(productId);
    setError('');
    setSuccessMessage('');
    try {
      const res = await setPrimaryProductImageAction(productId, imageId, api);
      setSuccessMessage(res.message);
      await refreshSelectedProduct(productId);
    } catch (e: unknown) {
      if (e instanceof AuthError && e.statusCode === 401) {
        setAuthStatus('unauthenticated');
        setCurrentUser(null);
        setError('انتهت الجلسة أو يجب تسجيل الدخول للمتابعة');
        return;
      }
      setError(e instanceof Error ? e.message : 'تعذر تعيين الصورة الأساسية');
    } finally {
      setActionLoadingId(null);
    }
  }

  async function handleDeleteProductImage(productId: string, imageId: string) {
    if (actionLoadingId) return;
    if (
      typeof window !== 'undefined' &&
      typeof window.confirm === 'function' &&
      !window.confirm('هل أنت متأكد من حذف هذه الصورة؟')
    ) {
      return;
    }
    setActionLoadingId(productId);
    setError('');
    setSuccessMessage('');
    try {
      const res = await deleteProductImageAction(productId, imageId, api);
      setSuccessMessage(res.message);
      await refreshSelectedProduct(productId);
    } catch (e: unknown) {
      if (e instanceof AuthError && e.statusCode === 401) {
        setAuthStatus('unauthenticated');
        setCurrentUser(null);
        setError('انتهت الجلسة أو يجب تسجيل الدخول للمتابعة');
        return;
      }
      setError(e instanceof Error ? e.message : 'تعذر حذف الصورة');
    } finally {
      setActionLoadingId(null);
    }
  }

  async function handleCreateProduct(dto: {
    name: string;
    description?: string | undefined;
    availabilityStatus: 'available' | 'unavailable';
    price?: string | undefined;
  }) {
    if (actionLoadingId) return;

    setActionLoadingId('create-product');
    setError('');
    setSuccessMessage('');

    try {
      const res = await createProductAction(dto, api);
      setSuccessMessage(res.message);
      setShowCreateProduct(false);
      await load('products');
    } catch (e: unknown) {
      if (e instanceof AuthError && e.statusCode === 401) {
        setAuthStatus('unauthenticated');
        setCurrentUser(null);
        setError('انتهت الجلسة أو يجب تسجيل الدخول للمتابعة');
        return;
      }
      if (e instanceof AuthError && e.statusCode === 403) {
        setError('غير مصرح لك بإنشاء المنتجات (يتطلب دور مدير المنتجات أو مدير النظام)');
        return;
      }
      setError(e instanceof Error ? e.message : 'تعذر إنشاء المنتج');
    } finally {
      setActionLoadingId(null);
    }
  }

  async function handleCreateAdjustment(dto: {
    userId: string;
    amount: string;
    direction: 'CREDIT' | 'DEBIT';
    reason: string;
  }) {
    if (actionLoadingId) return;

    setActionLoadingId('create-adjustment');
    setError('');
    setSuccessMessage('');

    try {
      const res = await executeCreateAdjustment(dto, api);
      setSuccessMessage(res.message);
      setShowCreateAdjustment(false);
      await load('ledger-adjustments');
    } catch (e: unknown) {
      if (e instanceof AuthError && e.statusCode === 401) {
        setAuthStatus('unauthenticated');
        setCurrentUser(null);
        setError('انتهت الجلسة أو يجب تسجيل الدخول للمتابعة');
        return;
      }
      if (e instanceof AuthError && e.statusCode === 403) {
        setError('غير مصرح لك بإنشاء تسوية أستاذ عام (يتطلب دور مالك النظام)');
        return;
      }
      setError(e instanceof Error ? e.message : 'تعذر إنشاء التسوية');
    } finally {
      setActionLoadingId(null);
    }
  }

  async function handleApproveAdjustment(id: string, creatorId?: string) {
    if (actionLoadingId) return;

    if (currentUser?.id && creatorId && currentUser.id === creatorId) {
      setError('لا يمكن لمنشئ التسوية اعتمادها بنفسه (يتطلب رقابة ثنائية)');
      return;
    }

    if (typeof window !== 'undefined' && !window.confirm('هل أنت متأكد من اعتماد وتطبيق هذه التسوية على الأستاذ العام؟')) {
      return;
    }

    setActionLoadingId(id);
    setError('');
    setSuccessMessage('');

    try {
      const res = await executeApproveAdjustment(id, currentUser?.id, creatorId, api);
      setSuccessMessage(res.message);
      await load('ledger-adjustments', '', pageOffset, pageLimit);
    } catch (e: unknown) {
      if (e instanceof AuthError && e.statusCode === 401) {
        setAuthStatus('unauthenticated');
        setCurrentUser(null);
        setError('انتهت الجلسة أو يجب تسجيل الدخول للمتابعة');
        return;
      }
      if (e instanceof AuthError && e.statusCode === 403) {
        setError('غير مصرح لك باعتماد التسوية (يتطلب دور مالك النظام)');
        return;
      }
      setError(e instanceof Error ? e.message : 'تعذر اعتماد التسوية');
    } finally {
      setActionLoadingId(null);
    }
  }

  async function handleRejectAdjustment(id: string, creatorId?: string) {
    if (actionLoadingId) return;

    if (currentUser?.id && creatorId && currentUser.id === creatorId) {
      setError('لا يمكن لمنشئ التسوية رفضها بنفسه (يتطلب رقابة ثنائية)');
      return;
    }

    const reason =
      typeof window !== 'undefined' ? window.prompt('سبب رفض التسوية (5 أحرف على الأقل):') : '';
    if (!reason || reason.trim().length < 5) {
      if (reason !== null) {
        setError('سبب الرفض إلزامي ويجب ألا يقل عن 5 أحرف');
      }
      return;
    }

    setActionLoadingId(id);
    setError('');
    setSuccessMessage('');

    try {
      const res = await executeRejectAdjustment(id, reason, currentUser?.id, creatorId, api);
      setSuccessMessage(res.message);
      await load('ledger-adjustments', '', pageOffset, pageLimit);
    } catch (e: unknown) {
      if (e instanceof AuthError && e.statusCode === 401) {
        setAuthStatus('unauthenticated');
        setCurrentUser(null);
        setError('انتهت الجلسة أو يجب تسجيل الدخول للمتابعة');
        return;
      }
      if (e instanceof AuthError && e.statusCode === 403) {
        setError('غير مصرح لك برفض التسوية (يتطلب دور مالك النظام)');
        return;
      }
      setError(e instanceof Error ? e.message : 'تعذر رفض التسوية');
    } finally {
      setActionLoadingId(null);
    }
  }

  async function handleLogout() {
    try {
      await logoutAdmin();
    } finally {
      setCurrentUser(null);
      setAuthStatus('unauthenticated');
      if (typeof window !== 'undefined') {
        window.location.href = '/login';
      }
    }
  }

  if (authStatus === 'checking') {
    return (
      <main className="admin-shell" dir="rtl">
        <div className="state" style={{ margin: 'auto' }}>
          جارٍ التحقق من الجلسة والصلاحيات…
        </div>
      </main>
    );
  }

  if (authStatus === 'unauthenticated') {
    return (
      <main className="admin-shell" dir="rtl">
        <div className="workspace" style={{ margin: 'auto', maxWidth: 520, padding: 32 }}>
          <div className="alert error">
            <strong>تنبيه:</strong> انتهت الجلسة أو يجب تسجيل الدخول للمتابعة.
          </div>
          <a
            href="/login"
            className="toolbar button"
            style={{
              display: 'inline-block',
              textAlign: 'center',
              textDecoration: 'none',
              padding: '12px 24px',
              marginTop: 12,
              background: '#1b9b89',
              color: '#fff',
              borderRadius: 10,
              fontWeight: 700,
            }}
          >
            الانتقال إلى صفحة تسجيل الدخول
          </a>
        </div>
      </main>
    );
  }

  if (authStatus === 'forbidden') {
    return (
      <main className="admin-shell" dir="rtl">
        <div className="workspace" style={{ margin: 'auto', maxWidth: 560, padding: 32 }}>
          <div className="panel" style={{ padding: 28 }}>
            <div className="alert error" role="alert">
              <strong>403 — غير مصرح:</strong> الحساب الحالي لا يملك صلاحيات إدارية للوصول إلى لوحة التحكم.
            </div>
            <p style={{ color: '#4b5563', lineHeight: 1.8 }}>
              المستخدم الحالي: <strong dir="ltr">{currentUser?.phoneNumberE164 ?? 'غير محدد'}</strong>
              <br />
              الأدوار المسجلة: <strong>{formatRoleLabels(currentUser?.roles)}</strong>
            </p>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="logout-btn"
              style={{ marginTop: 16, padding: '10px 18px' }}
            >
              تسجيل الخروج والتبديل لحساب إداري
            </button>
          </div>
        </div>
      </main>
    );
  }

  if (authStatus === 'error') {
    return (
      <main className="admin-shell" dir="rtl">
        <div className="workspace" style={{ margin: 'auto', maxWidth: 560, padding: 32 }}>
          <div className="panel" style={{ padding: 28 }}>
            <div className="alert error" role="alert">
              <strong>خطأ في الاتصال أو الخادم:</strong> {authError || 'تعذر التحقق من الجلسة حالياً.'}
            </div>
            <button
              type="button"
              onClick={() => void runAuthCheck()}
              className="order-btn order-btn-approve"
              style={{ padding: '10px 20px', fontSize: '0.95rem', marginTop: 12 }}
            >
              إعادة المحاولة
            </button>
          </div>
        </div>
      </main>
    );
  }

  const visibleSections = currentUser
    ? sections.filter((item) => canAccessSection(currentUser.roles, item.id))
    : sections;

  return (
    <main className="admin-shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">RS</span>
          <div>
            <strong>Referral Shop</strong>
            <small>مركز العمليات</small>
          </div>
        </div>
        <nav aria-label="التنقل الرئيسي">
          {visibleSections.map((item) => (
            <a
              key={item.id}
              href={item.path}
              className={section === item.id ? 'nav-item active' : 'nav-item'}
            >
              {item.label}
            </a>
          ))}
        </nav>
        <div className="security-note">
          الوصول محمي بالجلسة وRBAC
          <br />
          <small>لا توجد تعديلات مباشرة على Ledger</small>
        </div>
      </aside>
      <section className="workspace">
        <header className="topbar">
          <div>
            <span className="kicker">لوحة تحكم الإدارة</span>
            <h1>{sections.find((x) => x.id === section)?.label}</h1>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <span className="status-pill">● اتصال API</span>
            {currentUser && (
              <div className="user-badge">
                <div className="user-meta">
                  <span className="user-phone">{currentUser.phoneNumberE164}</span>
                  <span className="user-role">{formatRoleLabels(currentUser.roles)}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="logout-btn"
                  title="تسجيل الخروج من لوحة الإدارة"
                >
                  تسجيل الخروج
                </button>
              </div>
            )}
          </div>
        </header>
        <div className="content">
          {error && (
            <div
              className="alert error"
              role="alert"
              style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}
            >
              <span>{error}</span>
              <button
                type="button"
                className="link"
                disabled={loading}
                onClick={() =>
                  void load(
                    section,
                    section === 'users' ? search : '',
                    pageOffset,
                    pageLimit,
                    section === 'audit'
                      ? { action: auditActionFilter, entity: auditEntityFilter }
                      : undefined,
                  )
                }
              >
                إعادة المحاولة
              </button>
            </div>
          )}
          {successMessage && <div className="alert success" role="status">{successMessage}</div>}
          {section === 'products' && hasProductRole(currentUser?.roles) && (
            <div className="toolbar" style={{ marginBottom: 16 }}>
              <button
                type="button"
                onClick={() => setShowCreateProduct((prev) => !prev)}
                className="order-btn order-btn-approve"
                style={{ padding: '10px 18px', fontSize: '0.9rem' }}
              >
                {showCreateProduct ? 'إلغاء الإضافة' : 'إضافة منتج جديد +'}
              </button>
            </div>
          )}
          {section === 'products' && showCreateProduct && (
            <CreateProductForm
              disabled={actionLoadingId === 'create-product'}
              onSubmit={(dto) => void handleCreateProduct(dto)}
              onCancel={() => setShowCreateProduct(false)}
            />
          )}
          {section === 'ledger-adjustments' && hasAdjustmentCreateRole(currentUser?.roles) && (
            <div className="toolbar" style={{ marginBottom: 16 }}>
              <button
                type="button"
                onClick={() => setShowCreateAdjustment((prev) => !prev)}
                className="order-btn order-btn-approve"
                style={{ padding: '10px 18px', fontSize: '0.9rem' }}
              >
                {showCreateAdjustment ? 'إلغاء الإضافة' : 'إنشاء تسوية أستاذ عام +'}
              </button>
            </div>
          )}
          {section === 'ledger-adjustments' && showCreateAdjustment && (
            <CreateAdjustmentForm
              disabled={actionLoadingId === 'create-adjustment'}
              onSubmit={(dto) => void handleCreateAdjustment(dto)}
              onCancel={() => setShowCreateAdjustment(false)}
            />
          )}
          {section === 'users' && (
            <div className="toolbar">
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="بحث بالهاتف أو referral code"
              />
              <button
                type="button"
                disabled={loading}
                onClick={() => void load('users', search, 0, pageLimit)}
              >
                بحث
              </button>
            </div>
          )}
          {section === 'audit' && (
            <div className="toolbar" aria-label="تصفية سجل التدقيق">
              <input
                aria-label="تصفية حسب الحدث"
                value={auditActionFilter}
                onChange={(e) => setAuditActionFilter(e.target.value)}
                placeholder="تصفية بالحدث (مثال: order.approved)"
              />
              <input
                aria-label="تصفية حسب الكيان"
                value={auditEntityFilter}
                onChange={(e) => setAuditEntityFilter(e.target.value)}
                placeholder="تصفية بالكيان (مثال: order, user)"
              />
              <button
                type="button"
                disabled={loading}
                onClick={() =>
                  void load('audit', '', 0, pageLimit, {
                    action: auditActionFilter,
                    entity: auditEntityFilter,
                  })
                }
              >
                تطبيق الفلتر
              </button>
            </div>
          )}
          {loading ? (
            <div className="state">جارٍ تحميل البيانات…</div>
          ) : (
            <RenderSection
              section={section}
              data={data}
              currentUser={currentUser}
              onUserStatus={updateUser}
              selectedUser={selectedUser}
              onSelectUser={loadUserDetails}
              onCloseUser={() => setSelectedUser(null)}
              onAssignRole={handleAssignRole}
              onRemoveRole={handleRemoveRole}
              onRead={markRead}
              onMarkAllRead={markAllRead}
              onOrderAction={handleOrderAction}
              selectedOrder={selectedOrder}
              onSelectOrder={setSelectedOrder}
              onWithdrawalAction={handleWithdrawalAction}
              selectedWithdrawal={selectedWithdrawal}
              onSelectWithdrawal={setSelectedWithdrawal}
              onProductAction={handleProductAction}
              selectedProduct={selectedProduct}
              onSelectProduct={setSelectedProduct}
              onUploadProductImage={handleUploadProductImage}
              onSetPrimaryImage={handleSetPrimaryImage}
              onDeleteProductImage={handleDeleteProductImage}
              onAdjustmentApprove={handleApproveAdjustment}
              onAdjustmentReject={handleRejectAdjustment}
              canManageProducts={hasProductRole(currentUser?.roles)}
              actionLoadingId={actionLoadingId}
            />
          )}
          {section !== 'dashboard' && (
            <div className="toolbar" aria-label="التنقل بين الصفحات" style={{ marginTop: 16 }}>
              <button
                type="button"
                disabled={loading || pageOffset === 0}
                onClick={() =>
                  void load(
                    section,
                    section === 'users' ? search : '',
                    Math.max(pageOffset - pageLimit, 0),
                    pageLimit,
                    section === 'audit'
                      ? { action: auditActionFilter, entity: auditEntityFilter }
                      : undefined,
                  )
                }
              >
                السابق
              </button>
              <span style={{ alignSelf: 'center', fontSize: '0.9rem' }}>
                صفحة {Math.floor(pageOffset / pageLimit) + 1}
              </span>
              <button
                type="button"
                disabled={
                  loading ||
                  !(Array.isArray(data)
                    ? data.length === pageLimit
                    : Boolean(data?.hasMore))
                }
                onClick={() =>
                  void load(
                    section,
                    section === 'users' ? search : '',
                    pageOffset + pageLimit,
                    pageLimit,
                    section === 'audit'
                      ? { action: auditActionFilter, entity: auditEntityFilter }
                      : undefined,
                  )
                }
              >
                التالي
              </button>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span>عدد العناصر:</span>
                <select
                  aria-label="عدد العناصر في الصفحة"
                  disabled={loading}
                  value={pageLimit}
                  onChange={(e) => {
                    const nextLimit = Math.min(Math.max(Number(e.target.value), 1), 100);
                    void load(
                      section,
                      section === 'users' ? search : '',
                      0,
                      nextLimit,
                      section === 'audit'
                        ? { action: auditActionFilter, entity: auditEntityFilter }
                        : undefined,
                    );
                  }}
                >
                  <option value={20}>20</option>
                  <option value={50}>50</option>
                  <option value={100}>100</option>
                </select>
              </label>
              <button
                type="button"
                disabled={loading}
                onClick={() =>
                  void load(
                    section,
                    section === 'users' ? search : '',
                    pageOffset,
                    pageLimit,
                    section === 'audit'
                      ? { action: auditActionFilter, entity: auditEntityFilter }
                      : undefined,
                  )
                }
              >
                تحديث
              </button>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}

export function RenderSection({
  section,
  data,
  currentUser,
  onUserStatus,
  selectedUser,
  onSelectUser,
  onCloseUser,
  onAssignRole,
  onRemoveRole,
  onRead,
  onMarkAllRead,
  onOrderAction,
  selectedOrder,
  onSelectOrder,
  onWithdrawalAction,
  selectedWithdrawal,
  onSelectWithdrawal,
  onProductAction,
  selectedProduct,
  onSelectProduct,
  onUploadProductImage,
  onSetPrimaryImage,
  onDeleteProductImage,
  onAdjustmentApprove,
  onAdjustmentReject,
  canManageProducts = false,
  actionLoadingId,
}: {
  section: Section;
  data: any;
  currentUser?: CurrentUser | null | undefined;
  onUserStatus: (id: string, status: 'active' | 'suspended') => void;
  selectedUser?: any | null | undefined;
  onSelectUser?: ((id: string) => void) | undefined;
  onCloseUser?: (() => void) | undefined;
  onAssignRole?: ((id: string, role: string) => void) | undefined;
  onRemoveRole?: ((id: string, role: string) => void) | undefined;
  onRead: (id: string) => void;
  onMarkAllRead?: (() => void) | undefined;
  onOrderAction?: ((id: string, action: 'approve' | 'reject' | 'complete' | 'cancel') => void) | undefined;
  selectedOrder?: any | null | undefined;
  onSelectOrder?: ((order: any | null) => void) | undefined;
  onWithdrawalAction?: ((id: string, action: 'approve' | 'reject' | 'confirm-transfer' | 'fail') => void) | undefined;
  selectedWithdrawal?: any | null | undefined;
  onSelectWithdrawal?: ((withdrawal: any | null) => void) | undefined;
  onProductAction?: ((id: string, action: 'edit' | 'price' | 'toggle-availability' | 'toggle-status' | 'archive', row?: any) => void) | undefined;
  selectedProduct?: any | null | undefined;
  onSelectProduct?: ((product: any | null) => void) | undefined;
  onUploadProductImage?: ((productId: string, file: File, isPrimary: boolean) => void) | undefined;
  onSetPrimaryImage?: ((productId: string, imageId: string) => void) | undefined;
  onDeleteProductImage?: ((productId: string, imageId: string) => void) | undefined;
  onAdjustmentApprove?: ((id: string, creatorId?: string | undefined) => void) | undefined;
  onAdjustmentReject?: ((id: string, creatorId?: string | undefined) => void) | undefined;
  canManageProducts?: boolean | undefined;
  actionLoadingId?: string | null | undefined;
}) {
  if (!data) return <div className="state">لا توجد بيانات بعد.</div>;
  const pagedRows: any[] = Array.isArray(data) ? data : (data.items ?? []);
  if (section === 'dashboard') {
    const m = data.metrics ?? {};
    const canViewAudit =
      Array.isArray(currentUser?.roles) &&
      currentUser.roles.some((role) =>
        ['system_manager', 'system_owner'].includes(role),
      );
    const recentRows = Array.isArray(data.recent) ? data.recent : [];
    const showRecentAudit =
      canViewAudit || (currentUser == null && recentRows.length > 0);
    const baseCards: [string, unknown][] = [
      ['المستخدمون', m.users],
      ['المنتجات النشطة', m.products],
      ['طلبات معلقة', m.pending],
      ['طلبات مكتملة', m.completed],
    ];
    if (m.withdrawals !== undefined) {
      baseCards.push(['سحوبات قيد المعالجة', m.withdrawals]);
    }
    if (m.withdrawal_amount !== undefined) {
      baseCards.push(['مبالغ السحب', `${m.withdrawal_amount} YER`]);
    }
    if (m.commissions !== undefined) {
      baseCards.push(['إجمالي العمولات', `${m.commissions} YER`]);
    }
    return (
      <>
        <div className="metric-grid">
          {baseCards.map(([label, value]) => (
            <div className="metric" key={String(label)}>
              <span>{label}</span>
              <strong>{String(value ?? 0)}</strong>
            </div>
          ))}
        </div>
        {showRecentAudit ? (
          <Panel title="آخر العمليات">
            <Table rows={recentRows} columns={['action', 'entity_type', 'created_at']} />
          </Panel>
        ) : null}
      </>
    );
  }
  if (section === 'notifications') {
    const unreadCount = pagedRows.filter((row) => !row.is_read).length;
    return (
      <Panel title={`التنبيهات (غير مقروءة: ${unreadCount})`}>
        {unreadCount > 0 && onMarkAllRead && (
          <div className="toolbar" style={{ marginBottom: 12 }}>
            <button
              type="button"
              className="order-btn order-btn-approve"
              disabled={actionLoadingId === 'notifications-read-all'}
              onClick={onMarkAllRead}
            >
              {actionLoadingId === 'notifications-read-all'
                ? 'جارٍ التحديث…'
                : 'تحديد الكل كمقروء'}
            </button>
          </div>
        )}
        <Table
          rows={pagedRows}
          columns={['type', 'title', 'body', 'is_read', 'created_at']}
          action={(row: any) =>
            !row.is_read && (
              <button
                type="button"
                className="link"
                disabled={actionLoadingId === row.id || actionLoadingId === 'notifications-read-all'}
                onClick={() => onRead(row.id)}
              >
                {actionLoadingId === row.id ? 'جارٍ…' : 'تحديد كمقروء'}
              </button>
            )
          }
        />
      </Panel>
    );
  }
  if (section === 'users') {
    const canManageRoles = hasRoleManageRole(currentUser?.roles);
    return (
      <Panel title="دليل المستخدمين">
        {selectedUser && (
          <UserDetailsPanel
            profile={selectedUser}
            canManageRoles={canManageRoles}
            disabled={actionLoadingId === selectedUser?.user?.id}
            onClose={() => onCloseUser?.()}
            onAssignRole={(role) => onAssignRole?.(selectedUser.user.id, role)}
            onRemoveRole={(role) => onRemoveRole?.(selectedUser.user.id, role)}
          />
        )}
        <Table
          rows={pagedRows.map((row) => ({
            ...row,
            roles_display: formatRoleLabels(row?.roles),
          }))}
          columns={[
            'phone_number_e164',
            'status',
            'roles_display',
            'referral_code',
            'sponsor_referral_code',
            'referral_count',
            'created_at',
          ]}
          action={(row: any) => {
            const targetRoles: string[] = Array.isArray(row?.roles) ? row.roles : [];
            const targetIsSystemOwner = targetRoles.includes('system_owner');
            const actorIsSystemOwner =
              Array.isArray(currentUser?.roles) &&
              currentUser.roles.includes('system_owner');
            const isBusy = actionLoadingId === row.id;
            return (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <button
                  type="button"
                  className="link"
                  disabled={isBusy}
                  onClick={() => onSelectUser?.(row.id)}
                >
                  {canManageRoles ? 'تفاصيل / الأدوار' : 'تفاصيل'}
                </button>
                {targetIsSystemOwner && currentUser && !actorIsSystemOwner ? (
                  <span className="muted">محمي (مالك النظام)</span>
                ) : (
                  <button
                    type="button"
                    className="link"
                    disabled={isBusy}
                    onClick={() =>
                      onUserStatus(row.id, row.status === 'active' ? 'suspended' : 'active')
                    }
                  >
                    {row.status === 'active' ? 'تعطيل' : 'تفعيل'}
                  </button>
                )}
              </div>
            );
          }}
        />
      </Panel>
    );
  }
  if (section === 'orders')
    return (
      <Panel title={sectionsLabel(section)}>
        {selectedOrder && (
          <OrderDetailsPanel
            order={selectedOrder}
            onClose={() => onSelectOrder?.(null)}
          />
        )}
        <Table
          rows={pagedRows}
          columns={['orderNumber', 'customerPhoneSnapshot', 'status', 'totalAmount', 'createdAt']}
          action={(row: any) => (
            <OrderActionButtons
              order={row}
              disabled={actionLoadingId === row.id}
              onDetails={() => onSelectOrder?.(row)}
              onAction={(action) => onOrderAction?.(row.id, action)}
            />
          )}
        />
      </Panel>
    );
  if (section === 'withdrawals') {
    const canManageWithdrawals =
      !currentUser?.roles || hasWithdrawalManageRole(currentUser.roles);
    return (
      <Panel title={sectionsLabel(section)}>
        {selectedWithdrawal && (
          <WithdrawalDetailsPanel
            withdrawal={selectedWithdrawal}
            canViewPayout={canManageWithdrawals}
            onClose={() => onSelectWithdrawal?.(null)}
          />
        )}
        <Table
          rows={pagedRows}
          columns={['withdrawalNumber', 'phoneNumber', 'amount', 'method', 'status', 'requestedAt']}
          action={(row: any) => (
            <WithdrawalActionButtons
              withdrawal={row}
              canManage={canManageWithdrawals}
              disabled={actionLoadingId === row.id}
              onDetails={() => onSelectWithdrawal?.(row)}
              onAction={(action) => onWithdrawalAction?.(row.id, action)}
            />
          )}
        />
      </Panel>
    );
  }
  if (section === 'products')
    return (
      <Panel title={sectionsLabel(section)}>
        {selectedProduct && (
          <ProductImagesPanel
            product={selectedProduct}
            canManage={canManageProducts}
            disabled={actionLoadingId === selectedProduct.id}
            onClose={() => onSelectProduct?.(null)}
            onUpload={(file, isPrimary) => onUploadProductImage?.(selectedProduct.id, file, isPrimary)}
            onSetPrimary={(imageId) => onSetPrimaryImage?.(selectedProduct.id, imageId)}
            onDelete={(imageId) => onDeleteProductImage?.(selectedProduct.id, imageId)}
          />
        )}
        <Table
          rows={pagedRows}
          columns={['name', 'price', 'status', 'availabilityStatus', 'createdAt']}
          action={
            canManageProducts
              ? (row: any) => (
                  <ProductActionButtons
                    product={row}
                    disabled={actionLoadingId === row.id}
                    canManage={canManageProducts}
                    onImages={() => onSelectProduct?.(row)}
                    onEdit={() => onProductAction?.(row.id, 'edit', row)}
                    onPrice={() => onProductAction?.(row.id, 'price', row)}
                    onToggleAvailability={() =>
                      onProductAction?.(row.id, 'toggle-availability', row)
                    }
                    onToggleStatus={() => onProductAction?.(row.id, 'toggle-status', row)}
                    onArchive={() => onProductAction?.(row.id, 'archive', row)}
                  />
                )
              : undefined
          }
        />
      </Panel>
    );
  if (section === 'wallets')
    return (
      <Panel title="الأرصدة المسقطة من Ledger">
        <Table
          rows={pagedRows}
          columns={['phone_number_e164', 'available_balance', 'currency', 'updated_at']}
        />
      </Panel>
    );
  if (section === 'ledger-adjustments')
    return (
      <Panel title={sectionsLabel(section)}>
        <Table
          rows={pagedRows}
          columns={[
            'id',
            'user_phone',
            'amount',
            'direction',
            'reason',
            'status',
            'creator_phone',
            'created_at',
            'approver_phone',
            'approved_at',
            'rejector_phone',
            'rejected_at',
            'rejection_reason',
          ]}
          action={(row: any) => (
            <AdjustmentActionButtons
              adjustment={row}
              currentUserId={currentUser?.id}
              userRoles={currentUser?.roles}
              disabled={actionLoadingId === row.id}
              onApprove={() => onAdjustmentApprove?.(row.id, row.created_by)}
              onReject={() => onAdjustmentReject?.(row.id, row.created_by)}
            />
          )}
        />
      </Panel>
    );
  if (section === 'audit')
    return (
      <Panel title="سجل التدقيق غير القابل للتعديل">
        <Table
          rows={pagedRows.map((row) => ({
            ...row,
            action_display: formatAuditAction(row?.action),
            metadata_preview: formatAuditMetadata(row?.metadata),
          }))}
          columns={[
            'phone_number_e164',
            'action_display',
            'entity_type',
            'entity_id',
            'metadata_preview',
            'created_at',
          ]}
        />
      </Panel>
    );
  const rows = pagedRows;
  const columns = ['beneficiary_phone', 'source_phone', 'level', 'rate', 'commission_amount', 'status'];
  return (
    <Panel title={sectionsLabel(section)}>
      <Table rows={rows} columns={columns} />
    </Panel>
  );
}

export function OrderDetailsPanel({
  order,
  onClose,
}: {
  order: any;
  onClose: () => void;
}) {
  if (!order) return null;
  const items: any[] = Array.isArray(order?.items) ? order.items : [];
  return (
    <div
      className="panel"
      style={{ marginBottom: 16, padding: 16, border: '1px solid #cbd5e1', borderRadius: 8 }}
      aria-label="تفاصيل الطلب"
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <strong>تفاصيل الطلب: {order.orderNumber ?? order.id}</strong>
        <button type="button" className="link" onClick={onClose}>
          إغلاق
        </button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 8, marginBottom: 12, fontSize: '0.9rem' }}>
        <div><strong>الحالة:</strong> {order.status}</div>
        <div><strong>هاتف العميل:</strong> <span dir="ltr">{order.customerPhoneSnapshot ?? '—'}</span></div>
        <div><strong>الإجمالي:</strong> {order.totalAmount} {order.currency ?? 'YER'}</div>
        {order.rejectionReason && (
          <div><strong>سبب الرفض:</strong> {String(order.rejectionReason)}</div>
        )}
        {order.cancellationReason && (
          <div><strong>سبب الإلغاء:</strong> {String(order.cancellationReason)}</div>
        )}
      </div>
      {items.length === 0 ? (
        <div className="muted">لا توجد عناصر مسجلة لهذا الطلب.</div>
      ) : (
        <Table
          rows={items}
          columns={['productNameSnapshot', 'quantity', 'unitPriceSnapshot', 'lineTotal']}
        />
      )}
    </div>
  );
}

export function OrderActionButtons({
  order,
  disabled = false,
  onDetails,
  onAction,
}: {
  order: any;
  disabled?: boolean;
  onDetails?: () => void;
  onAction?: (action: 'approve' | 'reject' | 'complete' | 'cancel') => void;
}) {
  const status = String(order?.status || '').toUpperCase();
  const detailsButton = onDetails ? (
    <button
      type="button"
      className="link"
      disabled={disabled}
      onClick={onDetails}
      title="عرض تفاصيل الطلب"
    >
      التفاصيل
    </button>
  ) : null;

  if (status === 'PENDING') {
    return (
      <div className="order-actions">
        {detailsButton}
        <button
          type="button"
          className="order-btn order-btn-approve"
          disabled={disabled}
          onClick={() => onAction?.('approve')}
          title="قبول الطلب"
        >
          {disabled ? 'جارٍ…' : 'قبول'}
        </button>
        <button
          type="button"
          className="order-btn order-btn-reject"
          disabled={disabled}
          onClick={() => onAction?.('reject')}
          title="رفض الطلب"
        >
          {disabled ? 'جارٍ…' : 'رفض'}
        </button>
        <button
          type="button"
          className="order-btn order-btn-cancel"
          disabled={disabled}
          onClick={() => onAction?.('cancel')}
          title="إلغاء الطلب"
        >
          {disabled ? 'جارٍ…' : 'إلغاء'}
        </button>
      </div>
    );
  }

  if (status === 'APPROVED') {
    return (
      <div className="order-actions">
        {detailsButton}
        <button
          type="button"
          className="order-btn order-btn-complete"
          disabled={disabled}
          onClick={() => onAction?.('complete')}
          title="إكمال الطلب"
        >
          {disabled ? 'جارٍ…' : 'إكمال الطلب'}
        </button>
        <button
          type="button"
          className="order-btn order-btn-cancel"
          disabled={disabled}
          onClick={() => onAction?.('cancel')}
          title="إلغاء الطلب"
        >
          {disabled ? 'جارٍ…' : 'إلغاء'}
        </button>
      </div>
    );
  }

  if (!detailsButton) return null;
  return <div className="order-actions">{detailsButton}</div>;
}

export async function executeOrderLifecycleAction(
  orderId: string,
  action: 'approve' | 'reject' | 'complete' | 'cancel',
  reason?: string,
  fetcher: (path: string, init?: RequestInit) => Promise<any> = api,
  idempotencyKey = generateIdempotencyKey(),
): Promise<{ success: boolean; message: string }> {
  if (action === 'reject' || action === 'cancel') {
    if (!reason || !reason.trim()) {
      throw new Error(action === 'reject' ? 'سبب الرفض إلزامي' : 'سبب الإلغاء إلزامي');
    }
  }

  const endpoint = `/admin/orders/${orderId}/${action}`;
  const init: RequestInit = {
    method: 'POST',
    headers: {
      'Idempotency-Key': idempotencyKey,
    },
  };

  if (action === 'reject' || action === 'cancel') {
    init.body = JSON.stringify({ reason: reason!.trim() });
  }

  await fetcher(endpoint, init);

  const messages: Record<string, string> = {
    approve: 'تم قبول الطلب بنجاح',
    reject: 'تم رفض الطلب بنجاح',
    complete: 'تم إكمال الطلب بنجاح',
    cancel: 'تم إلغاء الطلب بنجاح',
  };

  return { success: true, message: messages[action] ?? 'تم تنفيذ العملية بنجاح' };
}

export function WithdrawalDetailsPanel({
  withdrawal,
  canViewPayout = false,
  onClose,
}: {
  withdrawal: any;
  canViewPayout?: boolean;
  onClose?: () => void;
}) {
  if (!withdrawal) return null;
  const payoutEntries =
    canViewPayout &&
    withdrawal.payoutDetailsSnapshot &&
    typeof withdrawal.payoutDetailsSnapshot === 'object'
      ? Object.entries(withdrawal.payoutDetailsSnapshot as Record<string, unknown>)
      : [];

  return (
    <div
      className="panel"
      style={{ padding: 20, marginBottom: 20, border: '1px solid #36b8a4' }}
      data-testid="withdrawal-details-panel"
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
        <h3 style={{ margin: 0, color: '#101b31' }}>
          تفاصيل السحب: {withdrawal.withdrawalNumber}
        </h3>
        {onClose && (
          <button type="button" className="order-btn order-btn-cancel" onClick={onClose}>
            إغلاق
          </button>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
        <div><strong>رقم السحب:</strong> {String(withdrawal.withdrawalNumber ?? '—')}</div>
        <div><strong>المستخدم:</strong> <span dir="ltr">{String(withdrawal.phoneNumber ?? withdrawal.userId ?? '—')}</span></div>
        <div><strong>المبلغ:</strong> {String(withdrawal.amount ?? '—')} {String(withdrawal.currency ?? 'YER')}</div>
        <div><strong>الرسوم:</strong> {String(withdrawal.fee ?? '0.00')} {String(withdrawal.currency ?? 'YER')}</div>
        <div><strong>الصافي:</strong> {String(withdrawal.netAmount ?? '—')} {String(withdrawal.currency ?? 'YER')}</div>
        <div><strong>الطريقة:</strong> {String(withdrawal.method ?? '—')}</div>
        <div><strong>الحالة:</strong> {String(withdrawal.status ?? '—')}</div>
        <div><strong>تاريخ الطلب:</strong> {String(withdrawal.requestedAt ?? '—')}</div>
        <div><strong>تاريخ الاعتماد:</strong> {String(withdrawal.approvedAt ?? '—')}</div>
        <div><strong>تاريخ الرفض:</strong> {String(withdrawal.rejectedAt ?? '—')}</div>
        <div><strong>تاريخ التحويل:</strong> {String(withdrawal.transferredAt ?? '—')}</div>
        <div><strong>تاريخ الفشل:</strong> {String(withdrawal.failedAt ?? '—')}</div>
        {withdrawal.transferReference && (
          <div><strong>مرجع التحويل:</strong> <span dir="ltr">{String(withdrawal.transferReference)}</span></div>
        )}
        {withdrawal.rejectionReason && (
          <div><strong>سبب الرفض:</strong> {String(withdrawal.rejectionReason)}</div>
        )}
        {withdrawal.failureReason && (
          <div><strong>سبب الفشل:</strong> {String(withdrawal.failureReason)}</div>
        )}
      </div>

      {canViewPayout && payoutEntries.length > 0 && (
        <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid #edf0f5' }}>
          <strong style={{ display: 'block', marginBottom: 8 }}>بيانات الصرف (Payout Snapshot):</strong>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 8 }}>
            {payoutEntries.map(([key, val]) => (
              <div key={key}>
                <strong>{key}:</strong> <span dir="ltr">{String(val ?? '—')}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function WithdrawalActionButtons({
  withdrawal,
  canManage = true,
  disabled = false,
  onDetails,
  onAction,
}: {
  withdrawal: any;
  canManage?: boolean;
  disabled?: boolean;
  onDetails?: () => void;
  onAction?: (action: 'approve' | 'reject' | 'confirm-transfer' | 'fail') => void;
}) {
  const status = String(withdrawal?.status || '').toUpperCase();
  const hasActions = canManage && (status === 'PENDING' || status === 'APPROVED');

  if (!onDetails && !hasActions) {
    return null;
  }

  return (
    <div className="order-actions">
      {onDetails && (
        <button
          type="button"
          className="link"
          disabled={disabled}
          onClick={onDetails}
          title="عرض تفاصيل السحب"
        >
          التفاصيل
        </button>
      )}
      {canManage && status === 'PENDING' && (
        <>
          <button
            type="button"
            className="order-btn order-btn-approve"
            disabled={disabled}
            onClick={() => onAction?.('approve')}
            title="اعتماد السحب"
          >
            {disabled ? 'جارٍ…' : 'اعتماد السحب'}
          </button>
          <button
            type="button"
            className="order-btn order-btn-reject"
            disabled={disabled}
            onClick={() => onAction?.('reject')}
            title="رفض السحب"
          >
            {disabled ? 'جارٍ…' : 'رفض السحب'}
          </button>
        </>
      )}
      {canManage && status === 'APPROVED' && (
        <>
          <button
            type="button"
            className="order-btn order-btn-complete"
            disabled={disabled}
            onClick={() => onAction?.('confirm-transfer')}
            title="تأكيد التحويل"
          >
            {disabled ? 'جارٍ…' : 'تأكيد التحويل'}
          </button>
          <button
            type="button"
            className="order-btn order-btn-reject"
            disabled={disabled}
            onClick={() => onAction?.('fail')}
            title="تسجيل فشل التحويل وإرجاع الرصيد"
          >
            {disabled ? 'جارٍ…' : 'فشل التحويل'}
          </button>
        </>
      )}
    </div>
  );
}

export function generateIdempotencyKey(): string {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
    return cryptoObj.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    cryptoObj.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export class WithdrawalTransferIdempotencyStore {
  private readonly keys = new Map<
    string,
    { transferReference: string; key: string }
  >();

  getOrCreateKey(withdrawalId: string, transferReference?: string): string {
    const normalizedRef = transferReference?.trim() ?? '';
    const existing = this.keys.get(withdrawalId);
    if (existing && existing.transferReference === normalizedRef) {
      return existing.key;
    }
    const key = generateIdempotencyKey();
    this.keys.set(withdrawalId, { transferReference: normalizedRef, key });
    return key;
  }

  clear(withdrawalId: string): void {
    this.keys.delete(withdrawalId);
  }
}

export async function executeWithdrawalLifecycleAction(
  withdrawalId: string,
  action: 'approve' | 'reject' | 'confirm-transfer' | 'fail',
  payload?: {
    reason?: string;
    transferReference?: string;
    idempotencyKey?: string;
  },
  fetcher: (path: string, init?: RequestInit) => Promise<any> = api,
): Promise<{ success: boolean; message: string }> {
  if (action === 'reject') {
    if (!payload?.reason || !payload.reason.trim()) {
      throw new Error('سبب الرفض إلزامي');
    }
  }
  if (action === 'fail') {
    if (!payload?.reason || payload.reason.trim().length < 5) {
      throw new Error('سبب فشل التحويل إلزامي ويجب ألا يقل عن 5 أحرف');
    }
  }

  const endpoint = `/admin/withdrawals/${withdrawalId}/${action}`;
  const idempotencyKey =
    payload?.idempotencyKey?.trim() || generateIdempotencyKey();
  const init: RequestInit = {
    method: 'POST',
    headers: {
      'Idempotency-Key': idempotencyKey,
    },
  };

  if (action === 'reject') {
    init.body = JSON.stringify({ reason: payload!.reason!.trim() });
  } else if (action === 'fail') {
    init.body = JSON.stringify({ reason: payload!.reason!.trim() });
  } else if (action === 'confirm-transfer') {
    const body: Record<string, string> = {};
    if (payload?.transferReference?.trim()) {
      body.transferReference = payload.transferReference.trim();
    }
    init.body = JSON.stringify(body);
  }

  await fetcher(endpoint, init);

  const messages: Record<string, string> = {
    approve: 'تم اعتماد السحب بنجاح',
    reject: 'تم رفض السحب بنجاح',
    'confirm-transfer': 'تم تأكيد تحويل السحب بنجاح',
    fail: 'تم تسجيل فشل التحويل وإرجاع الرصيد للمحفظة بنجاح',
  };

  return { success: true, message: messages[action] ?? 'تم تنفيذ العملية بنجاح' };
}

export function CreateProductForm({
  disabled = false,
  onSubmit,
  onCancel,
}: {
  disabled?: boolean;
  onSubmit: (dto: {
    name: string;
    description?: string | undefined;
    availabilityStatus: 'available' | 'unavailable';
    price?: string | undefined;
  }) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [availabilityStatus, setAvailabilityStatus] = useState<'available' | 'unavailable'>('available');
  const [price, setPrice] = useState('');

  return (
    <div className="panel" style={{ padding: 20, marginBottom: 20, border: '1px solid #36b8a4' }}>
      <h3 style={{ margin: '0 0 16px', color: '#101b31' }}>إضافة منتج جديد</h3>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit({
            name,
            description: description || undefined,
            availabilityStatus,
            price: price || undefined,
          });
        }}
        style={{ display: 'grid', gap: 14 }}
      >
        <div className="form-group">
          <label htmlFor="prod-name">اسم المنتج (إلزامي):</label>
          <input
            id="prod-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="مثال: عسل سدر دوعني ملكي فاخر"
            required
            disabled={disabled}
          />
        </div>
        <div className="form-group">
          <label htmlFor="prod-desc">الوصف (اختياري):</label>
          <textarea
            id="prod-desc"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="تفاصيل المنتج ومميزاته…"
            disabled={disabled}
            rows={3}
            style={{ border: '1px solid #d9e0eb', borderRadius: 10, padding: 10, fontFamily: 'inherit' }}
          />
        </div>
        <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
          <div className="form-group" style={{ flex: 1 }}>
            <label htmlFor="prod-avail">حالة التوفر:</label>
            <select
              id="prod-avail"
              value={availabilityStatus}
              onChange={(e) => setAvailabilityStatus(e.target.value as any)}
              disabled={disabled}
              style={{ border: '1px solid #d9e0eb', borderRadius: 10, padding: 10, fontFamily: 'inherit' }}
            >
              <option value="available">متاح</option>
              <option value="unavailable">غير متاح</option>
            </select>
          </div>
          <div className="form-group" style={{ flex: 1 }}>
            <label htmlFor="prod-price">السعر الأولي بالـ YER (اختياري):</label>
            <input
              id="prod-price"
              dir="ltr"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder="مثال: 25000"
              disabled={disabled}
            />
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
          <button
            type="submit"
            className="order-btn order-btn-approve"
            disabled={disabled}
            style={{ padding: '10px 20px', fontSize: '0.9rem' }}
          >
            {disabled ? 'جارٍ الحفظ…' : 'حفظ المنتج'}
          </button>
          <button
            type="button"
            className="order-btn order-btn-cancel"
            disabled={disabled}
            onClick={onCancel}
            style={{ padding: '10px 16px', fontSize: '0.9rem' }}
          >
            إلغاء
          </button>
        </div>
      </form>
    </div>
  );
}

export function ProductActionButtons({
  product,
  disabled = false,
  canManage = false,
  onImages,
  onEdit,
  onPrice,
  onToggleAvailability,
  onToggleStatus,
  onArchive,
}: {
  product: any;
  disabled?: boolean;
  canManage?: boolean;
  onImages?: () => void;
  onEdit?: () => void;
  onPrice?: () => void;
  onToggleAvailability?: () => void;
  onToggleStatus?: () => void;
  onArchive?: () => void;
}) {
  if (!canManage) return null;

  const isAvailable = product?.availabilityStatus === 'available';
  const isActive = product?.status === 'active';
  const isArchived = product?.status === 'archived';
  const mutationDisabled = disabled || isArchived;

  return (
    <div className="order-actions">
      {isArchived && <span className="badge">مؤرشف</span>}
      <button
        type="button"
        className="order-btn order-btn-complete"
        disabled={disabled}
        onClick={onImages}
        title="إدارة صور المنتج"
      >
        الصور
      </button>
      <button
        type="button"
        className="order-btn order-btn-complete"
        disabled={mutationDisabled}
        onClick={onEdit}
        title="تعديل بيانات المنتج"
      >
        {disabled ? 'جارٍ…' : 'تعديل'}
      </button>
      <button
        type="button"
        className="order-btn order-btn-approve"
        disabled={mutationDisabled}
        onClick={onPrice}
        title="تعديل السعر"
      >
        {disabled ? 'جارٍ…' : 'تعديل السعر'}
      </button>
      <button
        type="button"
        className={isAvailable ? 'order-btn order-btn-reject' : 'order-btn order-btn-approve'}
        disabled={mutationDisabled}
        onClick={onToggleAvailability}
        title="تبديل التوفر"
      >
        {disabled ? 'جارٍ…' : isAvailable ? 'تعطيل التوفر' : 'إتاحة المنتج'}
      </button>
      <button
        type="button"
        className={isActive ? 'order-btn order-btn-cancel' : 'order-btn order-btn-approve'}
        disabled={mutationDisabled}
        onClick={onToggleStatus}
        title="تبديل الحالة"
      >
        {disabled ? 'جارٍ…' : isActive ? 'إيقاف مؤقت' : 'تنشيط'}
      </button>
      {!isArchived && (
        <button
          type="button"
          className="order-btn order-btn-reject"
          disabled={mutationDisabled}
          onClick={onArchive}
          title="أرشفة المنتج"
        >
          {disabled ? 'جارٍ…' : 'أرشفة'}
        </button>
      )}
    </div>
  );
}

export async function archiveProductAction(
  productId: string,
  fetcher: (path: string, init?: RequestInit) => Promise<any> = api,
): Promise<{ success: boolean; product: any; message: string }> {
  const product = await fetcher(`/admin/products/${productId}`, {
    method: 'PATCH',
    body: JSON.stringify({ status: 'archived' }),
  });
  return { success: true, product, message: 'تمت أرشفة المنتج بنجاح' };
}

export async function uploadProductImageAction(
  productId: string,
  file: File,
  isPrimary = false,
  customFetch: typeof fetch = fetch,
): Promise<{ success: boolean; image: any; message: string }> {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('isPrimary', isPrimary ? 'true' : 'false');

  const response = await customFetch(`${API_BASE}/admin/products/${productId}/images/upload`, {
    method: 'POST',
    credentials: 'include',
    body: formData,
  });
  if (!response.ok) {
    if (response.status === 401) {
      throw new AuthError(401, 'انتهت الجلسة أو يجب تسجيل الدخول للمتابعة');
    }
    if (response.status === 403) {
      throw new AuthError(403, 'غير مصرح لك بتنفيذ هذه العملية (صلاحيات غير كافية)');
    }
    let message = `HTTP ${response.status}`;
    try {
      const errJson = await response.json();
      if (errJson?.message) {
        message = Array.isArray(errJson.message) ? errJson.message.join('، ') : String(errJson.message);
      }
    } catch {
      const text = await response.text().catch(() => '');
      if (text) message = text;
    }
    throw new Error(message);
  }
  const image = await response.json();
  return { success: true, image, message: 'تم رفع صورة المنتج بنجاح' };
}

export async function setPrimaryProductImageAction(
  productId: string,
  imageId: string,
  fetcher: (path: string, init?: RequestInit) => Promise<any> = api,
): Promise<{ success: boolean; image: any; message: string }> {
  const image = await fetcher(`/admin/products/${productId}/images/${imageId}/primary`, {
    method: 'POST',
  });
  return { success: true, image, message: 'تم تعيين الصورة الأساسية بنجاح' };
}

export async function deleteProductImageAction(
  productId: string,
  imageId: string,
  fetcher: (path: string, init?: RequestInit) => Promise<any> = api,
): Promise<{ success: boolean; message: string }> {
  await fetcher(`/admin/products/${productId}/images/${imageId}`, {
    method: 'DELETE',
  });
  return { success: true, message: 'تم حذف الصورة بنجاح' };
}

export function ProductImagesPanel({
  product,
  canManage = false,
  disabled = false,
  onClose,
  onUpload,
  onSetPrimary,
  onDelete,
}: {
  product: any;
  canManage?: boolean;
  disabled?: boolean;
  onClose: () => void;
  onUpload: (file: File, isPrimary: boolean) => void;
  onSetPrimary: (imageId: string) => void;
  onDelete: (imageId: string) => void;
}) {
  const images: any[] = Array.isArray(product?.images) ? product.images : [];
  const isArchived = product?.status === 'archived';
  const controlsDisabled = disabled || isArchived || !canManage;
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isPrimary, setIsPrimary] = useState(images.length === 0);

  return (
    <div
      className="panel"
      style={{ marginBottom: 16, padding: 16, border: '1px solid #cbd5e1', borderRadius: 8 }}
      aria-label="إدارة صور المنتج"
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <strong>صور المنتج: {product?.name}</strong>
        <button type="button" className="link" onClick={onClose}>
          إغلاق
        </button>
      </div>
      {isArchived && (
        <div className="alert error" style={{ marginBottom: 12 }}>
          هذا المنتج مؤرشف ولا يمكن رفع أو تعديل أو حذف صوره.
        </div>
      )}
      {images.length === 0 ? (
        <div className="muted" style={{ marginBottom: 12 }}>
          لا توجد صور لهذا المنتج حالياً.
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 10, marginBottom: 16 }}>
          {images.map((img) => (
            <div
              key={img.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                padding: 8,
                border: '1px solid #e2e8f0',
                borderRadius: 6,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                {img.url && (
                  <img
                    src={img.url}
                    alt={product?.name ?? 'product'}
                    style={{ width: 56, height: 56, objectFit: 'cover', borderRadius: 4 }}
                  />
                )}
                <div>
                  <div style={{ fontSize: '0.85rem' }}>{img.storageKey}</div>
                  {img.isPrimary && <span className="badge">الصورة الأساسية</span>}
                </div>
              </div>
              {canManage && !isArchived && (
                <div style={{ display: 'flex', gap: 8 }}>
                  {!img.isPrimary && (
                    <button
                      type="button"
                      className="order-btn order-btn-approve"
                      disabled={controlsDisabled}
                      onClick={() => onSetPrimary(img.id)}
                    >
                      تعيين كأساسية
                    </button>
                  )}
                  <button
                    type="button"
                    className="order-btn order-btn-reject"
                    disabled={controlsDisabled}
                    onClick={() => onDelete(img.id)}
                  >
                    حذف
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      {canManage && !isArchived && (
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={controlsDisabled}
            onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
          />
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <input
              type="checkbox"
              checked={isPrimary}
              disabled={controlsDisabled}
              onChange={(e) => setIsPrimary(e.target.checked)}
            />
            <span>تعيين كصورة أساسية</span>
          </label>
          <button
            type="button"
            className="order-btn order-btn-approve"
            disabled={controlsDisabled || !selectedFile}
            onClick={() => {
              if (selectedFile) {
                onUpload(selectedFile, isPrimary);
                setSelectedFile(null);
              }
            }}
          >
            {disabled ? 'جارٍ الرفع…' : 'رفع صورة'}
          </button>
        </div>
      )}
    </div>
  );
}

export async function createProductAction(
  dto: {
    name: string;
    description?: string | undefined;
    availabilityStatus?: 'available' | 'unavailable' | undefined;
    price?: string | undefined;
  },
  fetcher: (path: string, init?: RequestInit) => Promise<any> = api,
): Promise<{ success: boolean; product: any; message: string }> {
  const name = dto.name?.trim();
  if (!name) {
    throw new Error('اسم المنتج إلزامي');
  }
  if (name.length > 160) {
    throw new Error('اسم المنتج يجب ألا يتجاوز 160 حرفًا');
  }

  const payload: Record<string, any> = {
    name,
    availabilityStatus: dto.availabilityStatus ?? 'unavailable',
  };
  if (dto.description?.trim()) {
    payload.description = dto.description.trim();
  }

  const product = await fetcher('/admin/products', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

  if (dto.price && dto.price.trim()) {
    const amount = dto.price.trim();
    if (!/^(?:0|[1-9][0-9]{0,9})(?:\.[0-9]{1,2})?$/.test(amount)) {
      throw new Error('صيغة السعر غير صحيحة، يجب أن يكون رقمًا موجبًا');
    }
    await fetcher(`/admin/products/${product.id}/prices`, {
      method: 'POST',
      body: JSON.stringify({ amount, currency: 'YER' }),
    });
  }

  return { success: true, product, message: 'تم إنشاء المنتج بنجاح' };
}

export async function updateProductAction(
  productId: string,
  dto: {
    name?: string | undefined;
    description?: string | undefined;
    availabilityStatus?: 'available' | 'unavailable' | undefined;
    status?: 'active' | 'paused' | 'archived' | undefined;
  },
  fetcher: (path: string, init?: RequestInit) => Promise<any> = api,
): Promise<{ success: boolean; product: any; message: string }> {
  const payload: Record<string, any> = {};

  if (dto.name !== undefined) {
    const name = dto.name.trim();
    if (!name) throw new Error('اسم المنتج إلزامي');
    if (name.length > 160) throw new Error('اسم المنتج يجب ألا يتجاوز 160 حرفًا');
    payload.name = name;
  }
  if (dto.description !== undefined) {
    payload.description = dto.description.trim() || undefined;
  }
  if (dto.availabilityStatus !== undefined) {
    payload.availabilityStatus = dto.availabilityStatus;
  }
  if (dto.status !== undefined) {
    payload.status = dto.status;
  }

  const product = await fetcher(`/admin/products/${productId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });

  return { success: true, product, message: 'تم تحديث بيانات المنتج بنجاح' };
}

export async function updateProductPriceAction(
  productId: string,
  amount: string,
  fetcher: (path: string, init?: RequestInit) => Promise<any> = api,
): Promise<{ success: boolean; price: any; message: string }> {
  const trimmed = amount?.trim();
  if (!trimmed || !/^(?:0|[1-9][0-9]{0,9})(?:\.[0-9]{1,2})?$/.test(trimmed)) {
    throw new Error('صيغة السعر غير صحيحة، يجب أن يكون رقمًا موجبًا');
  }

  const price = await fetcher(`/admin/products/${productId}/prices`, {
    method: 'POST',
    body: JSON.stringify({ amount: trimmed, currency: 'YER' }),
  });

  return { success: true, price, message: 'تم تحديث سعر المنتج بنجاح' };
}

export async function toggleProductAvailabilityAction(
  productId: string,
  currentAvailability: 'available' | 'unavailable',
  fetcher: (path: string, init?: RequestInit) => Promise<any> = api,
): Promise<{ success: boolean; message: string }> {
  const next = currentAvailability === 'available' ? 'unavailable' : 'available';
  await fetcher(`/admin/products/${productId}`, {
    method: 'PATCH',
    body: JSON.stringify({ availabilityStatus: next }),
  });
  return {
    success: true,
    message: next === 'available' ? 'تم تعيين المنتج كمتاح' : 'تم تعيين المنتج كغير متاح',
  };
}

export async function toggleProductStatusAction(
  productId: string,
  currentStatus: 'active' | 'paused' | 'archived',
  fetcher: (path: string, init?: RequestInit) => Promise<any> = api,
): Promise<{ success: boolean; message: string }> {
  const next = currentStatus === 'active' ? 'paused' : 'active';
  await fetcher(`/admin/products/${productId}`, {
    method: 'PATCH',
    body: JSON.stringify({ status: next }),
  });
  return {
    success: true,
    message: next === 'active' ? 'تم تنشيط المنتج بنجاح' : 'تم إيقاف المنتج مؤقتًا',
  };
}

export function AdjustmentActionButtons({
  adjustment,
  currentUserId,
  userRoles,
  disabled = false,
  onApprove,
  onReject,
}: {
  adjustment: any;
  currentUserId?: string | undefined;
  userRoles?: string[] | undefined;
  disabled?: boolean | undefined;
  onApprove?: ((id: string) => void) | undefined;
  onReject?: ((id: string) => void) | undefined;
}) {
  const status = String(adjustment?.status || '').toUpperCase();
  const canMutate = hasAdjustmentMutateRole(userRoles);

  if (status !== 'PENDING') {
    return null;
  }

  if (!canMutate) {
    return null;
  }

  const isCreator = Boolean(currentUserId && adjustment?.created_by === currentUserId);

  if (isCreator) {
    return (
      <span
        className="dual-control-badge text-muted"
        title="لا يمكن لمنشئ التسوية اعتمادها بنفسه (يتطلب رقابة ثنائية)"
        style={{ fontSize: '0.82rem', color: '#8898aa', fontStyle: 'italic' }}
      >
        غير مصرح للمنشئ (رقابة ثنائية)
      </span>
    );
  }

  return (
    <div className="order-actions">
      <button
        type="button"
        className="order-btn order-btn-approve"
        disabled={disabled}
        onClick={() => onApprove?.(adjustment.id)}
        title="اعتماد التسوية وتطبيقها على الأستاذ العام"
      >
        {disabled ? 'جارٍ…' : 'اعتماد التسوية'}
      </button>
      <button
        type="button"
        className="order-btn order-btn-reject"
        disabled={disabled}
        onClick={() => onReject?.(adjustment.id)}
        title="رفض التسوية بدون أي أثر مالي"
      >
        {disabled ? 'جارٍ…' : 'رفض التسوية'}
      </button>
    </div>
  );
}

export function CreateAdjustmentForm({
  disabled = false,
  onSubmit,
  onCancel,
}: {
  disabled?: boolean | undefined;
  onSubmit: (dto: {
    userId: string;
    amount: string;
    direction: 'CREDIT' | 'DEBIT';
    reason: string;
  }) => void;
  onCancel: () => void;
}) {
  const [userId, setUserId] = useState('');
  const [amount, setAmount] = useState('');
  const [direction, setDirection] = useState<'CREDIT' | 'DEBIT'>('CREDIT');
  const [reason, setReason] = useState('');
  const [clientError, setClientError] = useState('');

  return (
    <div className="panel" style={{ padding: 20, marginBottom: 20, border: '1px solid #36b8a4' }}>
      <h3 style={{ margin: '0 0 16px', color: '#101b31' }}>إنشاء تسوية أستاذ عام جديدة (Ledger Adjustment)</h3>
      {clientError && (
        <div className="alert error" role="alert" style={{ marginBottom: 14 }}>
          {clientError}
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setClientError('');
          const trimmedUserId = userId.trim();
          const trimmedAmount = amount.trim();
          const trimmedReason = reason.trim();

          if (!trimmedUserId) {
            setClientError('معرف المستخدم (UUID) إلزامي');
            return;
          }
          const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
          if (!uuidRegex.test(trimmedUserId)) {
            setClientError('صيغة معرف المستخدم غير صالحة، يجب أن يكون بصيغة UUID');
            return;
          }

          if (!trimmedAmount || !/^\d+(?:\.\d{1,2})?$/.test(trimmedAmount) || Number(trimmedAmount) <= 0) {
            setClientError('المبلغ يجب أن يكون قيمة رقمية موجبة صحيحة أو بحد أقصى خانتين عشريتين (مثال: 1000 أو 1000.50)');
            return;
          }

          if (direction !== 'CREDIT' && direction !== 'DEBIT') {
            setClientError('اتجاه التسوية يجب أن يكون إيداع (CREDIT) أو خصم (DEBIT)');
            return;
          }

          if (!trimmedReason || trimmedReason.length < 10) {
            setClientError('سبب التسوية إلزامي ويجب ألا يقل عن 10 أحرف');
            return;
          }

          onSubmit({
            userId: trimmedUserId,
            amount: trimmedAmount,
            direction,
            reason: trimmedReason,
          });
        }}
        style={{ display: 'grid', gap: 14 }}
      >
        <div className="form-group">
          <label htmlFor="adj-user-id">معرّف المستخدم / المحفظة (User UUID):</label>
          <input
            id="adj-user-id"
            dir="ltr"
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
            placeholder="مثال: 12345678-1234-1234-1234-123456789abc"
            required
            disabled={disabled}
          />
        </div>

        <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
          <div className="form-group" style={{ flex: 1 }}>
            <label htmlFor="adj-amount">المبلغ بالريال اليمني (YER):</label>
            <input
              id="adj-amount"
              dir="ltr"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="مثال: 5000 أو 5000.00"
              required
              disabled={disabled}
            />
          </div>
          <div className="form-group" style={{ flex: 1 }}>
            <label htmlFor="adj-direction">الاتجاه المالي (CREDIT / DEBIT):</label>
            <select
              id="adj-direction"
              value={direction}
              onChange={(e) => setDirection(e.target.value as any)}
              disabled={disabled}
              style={{ border: '1px solid #d9e0eb', borderRadius: 10, padding: 10, fontFamily: 'inherit' }}
            >
              <option value="CREDIT">إيداع / إضافة رصيد (CREDIT)</option>
              <option value="DEBIT">خصم رصيد (DEBIT)</option>
            </select>
          </div>
        </div>

        <div className="form-group">
          <label htmlFor="adj-reason">سبب التسوية الإلزامي (10 أحرف على الأقل):</label>
          <textarea
            id="adj-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="يرجى كتابة سبب مالي وإداري مفصل للتسوية (10 أحرف كحد أدنى)…"
            disabled={disabled}
            rows={3}
            required
            style={{ border: '1px solid #d9e0eb', borderRadius: 10, padding: 10, fontFamily: 'inherit' }}
          />
        </div>

        <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
          <button
            type="submit"
            className="order-btn order-btn-approve"
            disabled={disabled}
            style={{ padding: '10px 20px', fontSize: '0.9rem' }}
          >
            {disabled ? 'جارٍ الحفظ…' : 'حفظ طلب التسوية'}
          </button>
          <button
            type="button"
            className="order-btn order-btn-cancel"
            disabled={disabled}
            onClick={onCancel}
            style={{ padding: '10px 16px', fontSize: '0.9rem' }}
          >
            إلغاء
          </button>
        </div>
      </form>
    </div>
  );
}

function nextAdjustmentIdempotencyKey(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `adj-${globalThis.crypto.randomUUID()}`;
  }
  return `adj-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function executeCreateAdjustment(
  payload: { userId: string; amount: string; direction: 'CREDIT' | 'DEBIT'; reason: string },
  fetcher: (path: string, init?: RequestInit) => Promise<any> = api,
  idempotencyKey = nextAdjustmentIdempotencyKey(),
): Promise<{ success: boolean; id: string; message: string }> {
  const trimmedUserId = payload.userId.trim();
  const trimmedAmount = payload.amount.trim();
  const trimmedReason = payload.reason.trim();

  if (!trimmedUserId) {
    throw new Error('معرف المستخدم إلزامي');
  }
  if (!trimmedAmount || !/^\d+(?:\.\d{1,2})?$/.test(trimmedAmount) || Number(trimmedAmount) <= 0) {
    throw new Error('المبلغ يجب أن يكون قيمة رقمية موجبة صالحة');
  }
  if (!['CREDIT', 'DEBIT'].includes(payload.direction)) {
    throw new Error('اتجاه التسوية يجب أن يكون CREDIT أو DEBIT');
  }
  if (!trimmedReason || trimmedReason.length < 10) {
    throw new Error('سبب التسوية إلزامي ويجب ألا يقل عن 10 أحرف');
  }

  const body = {
    userId: trimmedUserId,
    amount: trimmedAmount,
    direction: payload.direction,
    reason: trimmedReason,
  };

  const res = await fetcher('/admin/ledger-adjustments', {
    method: 'POST',
    headers: { 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify(body),
  });

  return {
    success: true,
    id: res?.id,
    message: 'تم إنشاء طلب التسوية بنجاح، بانتظار الاعتماد الرقابي (Dual-Control)',
  };
}

export async function executeApproveAdjustment(
  adjustmentId: string,
  currentUserId?: string | undefined,
  adjustmentCreatorId?: string | undefined,
  fetcher: (path: string, init?: RequestInit) => Promise<any> = api,
  idempotencyKey = nextAdjustmentIdempotencyKey(),
): Promise<{ success: boolean; message: string }> {
  if (currentUserId && adjustmentCreatorId && currentUserId === adjustmentCreatorId) {
    throw new Error('لا يمكن لمنشئ التسوية اعتمادها بنفسه (يتطلب رقابة ثنائية)');
  }
  const endpoint = `/admin/ledger-adjustments/${adjustmentId}/approve`;
  await fetcher(endpoint, {
    method: 'POST',
    headers: { 'Idempotency-Key': idempotencyKey },
  });
  return { success: true, message: 'تم اعتماد وتطبيق التسوية بنجاح على الأستاذ العام' };
}

export async function executeRejectAdjustment(
  adjustmentId: string,
  reason: string,
  currentUserId?: string | undefined,
  adjustmentCreatorId?: string | undefined,
  fetcher: (path: string, init?: RequestInit) => Promise<any> = api,
  idempotencyKey = nextAdjustmentIdempotencyKey(),
): Promise<{ success: boolean; message: string }> {
  if (currentUserId && adjustmentCreatorId && currentUserId === adjustmentCreatorId) {
    throw new Error('لا يمكن لمنشئ التسوية رفضها بنفسه (يتطلب رقابة ثنائية)');
  }
  const trimmedReason = reason.trim();
  if (trimmedReason.length < 5) {
    throw new Error('سبب الرفض إلزامي ويجب ألا يقل عن 5 أحرف');
  }
  const endpoint = `/admin/ledger-adjustments/${adjustmentId}/reject`;
  await fetcher(endpoint, {
    method: 'POST',
    headers: { 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify({ reason: trimmedReason }),
  });
  return { success: true, message: 'تم رفض التسوية بنجاح دون أي أثر مالي' };
}

function sectionsLabel(section: Section) {
  return (
    (
      {
        products: 'كتالوج المنتجات',
        orders: 'قائمة الطلبات',
        commissions: 'مراجعة العمولات',
        withdrawals: 'طلبات السحب',
        'ledger-adjustments': 'تسويات الأستاذ العام',
      } as Record<string, string>
    )[section] ?? section
  );
}
function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="panel">
      <div className="panel-head">
        <h2>{title}</h2>
        <span className="muted">بيانات حقيقية من API</span>
      </div>
      {children}
    </section>
  );
}
function Table({
  rows,
  columns,
  action,
}: {
  rows: any[];
  columns: string[];
  action?: ((row: any) => React.ReactNode) | undefined;
}) {
  if (!rows.length) return <div className="empty">لا توجد سجلات مطابقة.</div>;
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c}>{columnLabel(c)}</th>
            ))}
            {action && <th>إجراء</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={row.id ?? index}>
              {columns.map((c) => (
                <td key={c}>
                  {getCellValue(row, c)}
                </td>
              ))}
              {action && <td>{action(row)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export function getCellValue(row: any, column: string): string {
  if (column === 'price') {
    if (row.currentPrice?.amount) return `${row.currentPrice.amount} ${row.currentPrice.currency ?? 'YER'}`;
    if (row.amount) return `${row.amount} YER`;
    return '—';
  }
  const direct = row[column];
  if (direct !== undefined && direct !== null) {
    if (typeof direct === 'object') return JSON.stringify(direct);
    return String(direct);
  }
  const fallbacks: Record<string, string[]> = {
    phoneNumber: ['phone_number_e164', 'customerPhoneSnapshot'],
    customerPhoneSnapshot: ['phone_number_e164', 'phoneNumber'],
    commission_amount: ['amount'],
    amount: ['commission_amount'],
    orderNumber: ['order_number'],
    withdrawalNumber: ['withdrawal_number'],
    availabilityStatus: ['availability_status'],
    createdAt: ['created_at', 'requestedAt'],
    requestedAt: ['created_at', 'createdAt'],
    totalAmount: ['total_amount'],
    user_phone: ['userId', 'user_id'],
    creator_phone: ['created_by', 'createdBy'],
    approver_phone: ['approved_by', 'approvedBy'],
    approvedAt: ['approved_at'],
    approved_at: ['approvedAt'],
  };
  for (const alt of fallbacks[column] ?? []) {
    const val = row[alt];
    if (val !== undefined && val !== null) {
      if (typeof val === 'object') return JSON.stringify(val);
      return String(val);
    }
  }
  return '—';
}
export function columnLabel(value: string) {
  return (
    (
      {
        phone_number_e164: 'الهاتف',
        customerPhoneSnapshot: 'الهاتف',
        phoneNumber: 'الهاتف',
        status: 'الحالة',
        referral_code: 'كود الإحالة',
        sponsor_referral_code: 'Sponsor',
        referral_count: 'الإحالات',
        created_at: 'التاريخ',
        createdAt: 'التاريخ',
        requestedAt: 'التاريخ',
        updated_at: 'تاريخ التحديث',
        action: 'الحدث',
        entity_type: 'الهدف',
        title: 'العنوان',
        is_read: 'مقروء',
        name: 'الاسم',
        price: 'السعر',
        availability_status: 'التوفر',
        availabilityStatus: 'التوفر',
        order_number: 'رقم الطلب',
        orderNumber: 'رقم الطلب',
        total_amount: 'الإجمالي',
        totalAmount: 'الإجمالي',
        available_balance: 'الرصيد المتاح',
        currency: 'العملة',
        beneficiary_phone: 'المستفيد',
        source_phone: 'المصدر',
        level: 'المستوى',
        rate: 'النسبة',
        amount: 'المبلغ',
        commission_amount: 'المبلغ',
        withdrawal_number: 'رقم السحب',
        withdrawalNumber: 'رقم السحب',
        method: 'الطريقة',
        direction: 'الاتجاه',
        reason: 'السبب',
        user_phone: 'المستخدم',
        creator_phone: 'المنشئ',
        approver_phone: 'المعتمد',
        created_by: 'المنشئ',
        createdBy: 'المنشئ',
        approved_by: 'المعتمد',
        approvedBy: 'المعتمد',
        approved_at: 'تاريخ الاعتماد',
        approvedAt: 'تاريخ الاعتماد',
        rejector_phone: 'الرافض',
        rejected_at: 'تاريخ الرفض',
        rejection_reason: 'سبب الرفض',
        ledger_entry_id: 'قيد الأستاذ',
        adjustment_id: 'معرف التسوية',
        roles_display: 'الأدوار',
        action_display: 'الحدث',
        entity_id: 'معرف الكيان',
        metadata_preview: 'التفاصيل',
        body: 'النص',
        productNameSnapshot: 'المنتج',
        quantity: 'الكمية',
        unitPriceSnapshot: 'سعر الوحدة',
        lineTotal: 'المجموع',
      } as Record<string, string>
    )[value] ?? value
  );
}

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  'user.activated': 'تفعيل مستخدم',
  'user.deactivated': 'تعطيل مستخدم',
  'user.role_assigned': 'منح دور لمستخدم',
  'user.role_removed': 'إزالة دور من مستخدم',
  'product.created': 'إنشاء منتج',
  'product.updated': 'تعديل منتج',
  'product.archived': 'أرشفة منتج',
  'product.price_created': 'تحديث سعر منتج',
  'product.image_added': 'إضافة صورة منتج',
  'product.image_removed': 'حذف صورة منتج',
  'order.created': 'إنشاء طلب',
  'order.approved': 'اعتماد طلب',
  'order.rejected': 'رفض طلب',
  'order.completed': 'إكمال طلب',
  'order.cancelled': 'إلغاء طلب',
  'withdrawal.created': 'إنشاء طلب سحب',
  'withdrawal.approved': 'اعتماد سحب',
  'withdrawal.rejected': 'رفض سحب',
  'withdrawal.transferred': 'تأكيد تحويل سحب',
  'withdrawal.failed': 'فشل تحويل سحب',
  'ledger_adjustment.created': 'إنشاء تسوية أستاذ',
  'ledger_adjustment.approved': 'اعتماد تسوية أستاذ',
  'ledger_adjustment.rejected': 'رفض تسوية أستاذ',
  'notification.read': 'قراءة تنبيه',
  'notification.read_all': 'قراءة جميع التنبيهات',
};

export function formatAuditAction(action?: string | null): string {
  if (!action) return '—';
  return AUDIT_ACTION_LABELS[action] ?? action;
}

const REDACTED_KEYS = new Set(['password', 'passwordhash', 'token', 'secret', 'sessionid', 'cookie']);

export function formatAuditMetadata(metadata: unknown): string {
  if (!metadata || typeof metadata !== 'object') return '—';
  const safeEntries = Object.entries(metadata as Record<string, unknown>).filter(
    ([key]) => !REDACTED_KEYS.has(key.toLowerCase()),
  );
  if (safeEntries.length === 0) return '—';
  const raw = safeEntries.map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`).join(' | ');
  return raw.length > 120 ? `${raw.slice(0, 117)}...` : raw;
}

export function UserDetailsPanel({
  profile,
  canManageRoles = false,
  disabled = false,
  onClose,
  onAssignRole,
  onRemoveRole,
}: {
  profile: any;
  canManageRoles?: boolean;
  disabled?: boolean;
  onClose: () => void;
  onAssignRole: (role: string) => void;
  onRemoveRole: (role: string) => void;
}) {
  const user = profile?.user ?? {};
  const roles: string[] = Array.isArray(user?.roles) ? user.roles : [];
  const availableToAdd = ALL_ROLES.filter((role) => !roles.includes(role));
  const [selectedRole, setSelectedRole] = useState<string>(availableToAdd[0] ?? '');

  useEffect(() => {
    setSelectedRole(availableToAdd[0] ?? '');
  }, [user?.id, roles.join(',')]);

  return (
    <div
      className="panel"
      style={{ marginBottom: 16, padding: 16, border: '1px solid #cbd5e1', borderRadius: 8 }}
      aria-label="تفاصيل المستخدم وإدارة الأدوار"
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <strong>تفاصيل المستخدم: {user.phone_number_e164 ?? user.id}</strong>
        <button type="button" className="link" onClick={onClose}>
          إغلاق
        </button>
      </div>
      <div style={{ display: 'grid', gap: 8, marginBottom: 12, fontSize: '0.9rem' }}>
        <div>الحالة: <strong>{user.status}</strong></div>
        <div>رمز الإحالة: <strong>{user.referral_code}</strong></div>
        <div>الأدوار الحالية: <strong>{formatRoleLabels(roles)}</strong></div>
      </div>
      {canManageRoles ? (
        <div style={{ display: 'grid', gap: 10 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            {roles.map((role) => (
              <span
                key={role}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '4px 10px',
                  borderRadius: 6,
                  background: '#f1f5f9',
                }}
              >
                <span>{ROLE_LABELS[role] ?? role}</span>
                <button
                  type="button"
                  className="link"
                  disabled={disabled}
                  onClick={() => onRemoveRole(role)}
                >
                  إزالة
                </button>
              </span>
            ))}
          </div>
          {availableToAdd.length > 0 && (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <select
                aria-label="اختيار دور لإضافته"
                disabled={disabled}
                value={selectedRole}
                onChange={(e) => setSelectedRole(e.target.value)}
              >
                {availableToAdd.map((role) => (
                  <option key={role} value={role}>
                    {ROLE_LABELS[role] ?? role}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="order-btn order-btn-approve"
                disabled={disabled || !selectedRole}
                onClick={() => selectedRole && onAssignRole(selectedRole)}
              >
                إضافة دور
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="muted">إدارة الأدوار متاحة لمالك النظام (system_owner) فقط.</div>
      )}
    </div>
  );
}
