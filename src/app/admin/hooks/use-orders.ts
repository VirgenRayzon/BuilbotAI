"use client";

import { operationStorageKey, storedOrderOperation, clearStoredOrderOperation, sessionOperationStorage } from '@/lib/order-operation-cache';
import type { StaffPaymentRequest, ReconcileRefund } from '@/lib/order-payment';
import type { OrderOperation } from '@/lib/server/order-operations';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth, useFirestore } from '@/firebase';
import { onIdTokenChanged } from 'firebase/auth';
import { useCollection } from '@/firebase/firestore/use-collection';
import { collection, query, orderBy, limit } from 'firebase/firestore';
import { fetchAdminOrdersPageAction } from '../order-query-actions';
import type {
    Order,
    OrderFulfillmentStage,
    OrderRefundDestination,
    PaymentStatus,
    UserProfile,
} from '@/lib/types';
import { useToast } from "@/hooks/use-toast";
import {
    updateReservationStatus,
    updateOrderPaymentStatusByStaff,
    updateOrderFulfillmentStageByStaff,
    confirmOrderPhysicalStockReturn,
    sweepExpiredPendingOrders,
} from '@/app/checkout-actions';
import { getOrderFulfillmentStageLabel } from '@/lib/order-workflow';
import { manageReservation, clearAllOrders } from '../reservation-actions';
import { refundOrderByStaff, reconcileOrderRefundByStaff } from '../order-refund-actions';

export interface StaffRefundSubmission {
    amount: number;
    destination: OrderRefundDestination;
    reason: string;
    reference?: string;
    proofUrl?: string;
}

export {
    HEAD_ORDERS_LIMIT,
    createOrdersHeadQueryConfig,
    mergePagedOrders,
    deriveOrdersStats,
    shouldTriggerHeadRefresh,
    shouldTriggerAuthFetch,
} from './use-orders-helpers';
import {
    HEAD_ORDERS_LIMIT,
    mergePagedOrders,
    deriveOrdersStats,
    shouldTriggerHeadRefresh,
} from './use-orders-helpers';

export function createOrdersHeadQuery(firestore: any, limitCount = HEAD_ORDERS_LIMIT) {
    return query(
        collection(firestore, 'orders'),
        orderBy('createdAt', 'desc'),
        limit(limitCount)
    );
}

export function useOrders(_profile?: UserProfile | null) {
    const firestore = useFirestore();
    const auth = useAuth();
    const { toast } = useToast();
    const retries = useRef(new Map<string, OrderOperation>());
    const operationFor = (orderId: string, payload: unknown, snapshot?: OrderOperation) => {
        const revision = orders.find(order => order.id === orderId)?.workflowRevision || 0;
        const key = operationStorageKey(auth?.currentUser?.uid || 'signed-out', orderId, payload);
        let operation = retries.current.get(key);
        if (!operation) { operation = storedOrderOperation(sessionOperationStorage(), key, snapshot || { operationId: crypto.randomUUID(), expectedRevision: revision }); retries.current.set(key, operation); }
        return operation;
    };
    const clearOperation = (orderId: string, payload: unknown) => {
        const key = operationStorageKey(auth?.currentUser?.uid || 'signed-out', orderId, payload);
        retries.current.delete(key); clearStoredOrderOperation(sessionOperationStorage(), key);
    };
    const [isSweepingExpired, setIsSweepingExpired] = useState(false);
    const [pagedOrders, setPagedOrders] = useState<Order[]>([]);
    const [ordersLoading, setOrdersLoading] = useState(true);
    const [totalCount, setTotalCount] = useState(0);
    const [stageCounts, setStageCounts] = useState<Record<string, number>>({});
    const [nextCursor, setNextCursor] = useState<string | null>(null);
    const [refreshTrigger, setRefreshTrigger] = useState(0);

    // Maintain a small limit(25) live onSnapshot head listener ONLY on page 1 with default unfiltered view
    const headQuery = useMemo(() => {
        if (!firestore) return null;
        return createOrdersHeadQuery(firestore, HEAD_ORDERS_LIMIT);
    }, [firestore]);

    const { data: headOrders } = useCollection<Order>(headQuery);
    const headIdsRef = useRef<string>('');

    // Trigger page refresh when a new order arrives at the head
    useEffect(() => {
        if (!headOrders) return;
        const currentHeadIds = headOrders.map(o => o.id).join(',');
        if (shouldTriggerHeadRefresh(headIdsRef.current, currentHeadIds)) {
            setRefreshTrigger(v => v + 1);
        }
        headIdsRef.current = currentHeadIds;
    }, [headOrders]);

    // Cold-start auth race condition fix: subscribe to onIdTokenChanged and watch profile?.uid
    useEffect(() => {
        if (!auth) return;
        const unsubscribe = onIdTokenChanged(auth, (user) => {
            if (user) {
                setRefreshTrigger(v => v + 1);
            } else if (!user && !_profile) {
                setOrdersLoading(false);
            }
        });
        return () => unsubscribe();
    }, [auth, _profile]);

    useEffect(() => {
        if (_profile?.id) {
            setRefreshTrigger(v => v + 1);
        }
    }, [_profile?.id]);

    const fetchPage = useCallback(async (options: { cursor?: string | null; append?: boolean } = {}) => {
        const user = auth?.currentUser;
        if (!user) {
            if (!_profile) {
                setOrdersLoading(false);
            }
            return;
        }
        setOrdersLoading(true);
        try {
            const idToken = await user.getIdToken();
            const result = await fetchAdminOrdersPageAction({
                idToken,
                options: {
                    pageSize: 25,
                    cursor: options.cursor || null,
                    archived: false,
                    stage: 'all',
                },
            });
            if (options.append) {
                setPagedOrders(prev => mergePagedOrders(prev, result.orders));
            } else {
                setPagedOrders(result.orders);
            }
            setTotalCount(result.totalCount);
            setStageCounts(result.stageCounts);
            setNextCursor(result.nextCursor);
        } catch (err) {
            console.error('Failed to fetch admin orders page:', err);
        } finally {
            setOrdersLoading(false);
        }
    }, [auth, _profile]);

    useEffect(() => {
        fetchPage();
    }, [fetchPage, refreshTrigger]);

    const orders = pagedOrders.length > 0 ? pagedOrders : (headOrders || []);

    const handleReservationAction = async (
        orderId: string,
        action: 'archive' | 'restore' | 'delete'
    ) => {
        try {
            const user = auth?.currentUser;
            if (!user) throw new Error('Please sign in again.');
            const idToken = await user.getIdToken();
            const result = await manageReservation({ orderId, action, idToken, operation: operationFor(orderId, { action }) });
            if (!result.success) throw new Error(result.error);
            clearOperation(orderId, { action });
            setRefreshTrigger(v => v + 1);
            const label =
                action === 'archive' ? 'Archived' : action === 'restore' ? 'Restored' : 'Deleted';
            toast({
                title: `Order ${label}`,
                description:
                    action === 'delete'
                        ? 'The order has been permanently removed.'
                        : `The order has been ${label.toLowerCase()}.`,
            });
            return true;
        } catch (error) {
            console.error(`Error performing order ${action}:`, error);
            toast({
                title: 'Action Failed',
                description: error instanceof Error ? error.message : 'Order action failed.',
                variant: 'destructive',
            });
            return false;
        }
    };

    const handleUpdateOrder = async (orderId: string, newStatus: Order['status']) => {
        if (!firestore) return false;
        try {
            const user = auth?.currentUser;
            if (!user) throw new Error('Please sign in again.');
            const result = await updateReservationStatus(orderId, newStatus, await user.getIdToken(), operationFor(orderId, { newStatus }));
            if (!result.success) {
                throw new Error(result.error);
            }
            toast({
                title: newStatus === 'cancelled' ? 'Order Cancelled' : 'Order Status Updated',
                description:
                    newStatus === 'cancelled'
                        ? `Order ${orderId.substring(0, 8)} cancelled and reserved stock returned.`
                        : `Order ${orderId.substring(0, 8)} status updated to ${newStatus}.`,
            });
            clearOperation(orderId, { newStatus });
            setRefreshTrigger(v => v + 1);
            return true;
        } catch (error) {
            console.error('Error updating order status:', error);
            toast({
                title: 'Update Failed',
                description: error instanceof Error ? error.message : 'Failed to update order status.',
                variant: 'destructive',
            });
            return false;
        }
    };

    const handleUpdateOrderPaymentStatus = async (
        orderId: string,
        newPaymentStatus: PaymentStatus,
        reason?: string,
        request?: StaffPaymentRequest
    ) => {
        if (!firestore) return false;
        try {
            const user = auth?.currentUser;
            if (!user) throw new Error('Please sign in again.');
            const idToken = await user.getIdToken();
            const result = await updateOrderPaymentStatusByStaff(
                orderId,
                newPaymentStatus,
                idToken,
                reason,
                operationFor(orderId, { newPaymentStatus, reason: reason || "" }, request?.operation),
                request?.cashConfirmation
            );
            if (!result.success) {
                if (result.error?.includes('This order changed')) clearOperation(orderId, { newPaymentStatus, reason: reason || "" });
                throw new Error(result.error);
            }
            toast({
                title: 'Payment Request Confirmed',
                description: `Payment request recorded for order ${orderId.substring(0, 8)}. Its current payment status is shown on the order.`,
            });
            clearOperation(orderId, { newPaymentStatus, reason: reason || "" });
            setRefreshTrigger(v => v + 1);
            return true;
        } catch (error) {
            console.error('Error updating order payment status:', error);
            toast({
                title: 'Payment Update Failed',
                description: error instanceof Error ? error.message : 'Failed to update payment status.',
                variant: 'destructive',
            });
            return false;
        }
    };

    const handleUpdateFulfillmentStage = async (
        orderId: string,
        stage: OrderFulfillmentStage,
        operation: OrderOperation
    ) => {
        try {
            const user = auth?.currentUser;
            if (!user) throw new Error('Please sign in again.');
            const token = await user.getIdToken(true);
            const result = await updateOrderFulfillmentStageByStaff({
                orderId,
                stage,
                idToken: token,
                operation,
            });
            if (!result.success) throw new Error(result.error);
            const targetOrder = orders.find((o) => o.id === orderId);
            const stageLabel = getOrderFulfillmentStageLabel({
                status: targetOrder?.status ?? 'pending',
                shippingMethod: targetOrder?.shippingMethod,
                paymentMethod: targetOrder?.paymentMethod,
                fulfillmentStage: stage,
            });
            toast({
                title: 'Fulfillment Updated',
                description: `Order moved to ${stageLabel}.`,
            });
            setRefreshTrigger(v => v + 1);
            return true;
        } catch (error) {
            console.error('handleUpdateFulfillmentStage error:', error);
            toast({
                title: 'Fulfillment Update Failed',
                description: error instanceof Error ? error.message : 'Unable to update order.',
                variant: 'destructive',
            });
            return false;
        }
    };

    const handleRefundOrder = async (orderId: string, input: StaffRefundSubmission) => {
        try {
            const user = auth?.currentUser;
            if (!user) throw new Error('Please sign in again.');
            const result = await refundOrderByStaff({
                orderId,
                amount: input.amount,
                destination: input.destination,
                reason: input.reason,
                reference: input.reference,
                proofUrl: input.proofUrl,
                operationId: operationFor(orderId, { refund: input }).operationId,
                idToken: await user.getIdToken(),
            });
            if (!result.success) {
                if (result.retryable) clearOperation(orderId, { refund: input });
                if (result.pending) {
                    toast({ title: 'Refund Outcome Unconfirmed', description: 'Keep the refund on hold. Use Verify Pending Refund to check the provider result.' });
                    return false;
                }
                throw new Error(result.error);
            }
            toast({
                title: result.pending ? 'Refund Pending' : 'Refund Issued',
                description: result.pending
                    ? 'PayMongo is processing the refund. You can reconcile status from Order History.'
                    : `Refund recorded (${result.reference}).`,
            });
            clearOperation(orderId, { refund: input });
            setRefreshTrigger(v => v + 1);
            return true;
        } catch (error) {
            toast({
                title: 'Refund Failed',
                description: error instanceof Error ? error.message : 'Unable to issue refund.',
                variant: 'destructive',
            });
            return false;
        }
    };

    const handleReconcileRefund: ReconcileRefund = async (orderId, reference) => {
        try {
            const user = auth?.currentUser;
            if (!user) throw new Error('Please sign in again.');
            const result = await reconcileOrderRefundByStaff({
                orderId,
                reference,
                idToken: await user.getIdToken(),
            });
            if (!result.success) throw new Error(result.error);
            toast({
                title:
                    result.status === 'succeeded'
                        ? 'Refund Confirmed'
                        : result.status === 'pending'
                          ? 'Refund Still Pending'
                          : result.status === 'failed' ? 'Refund Confirmed Failed' : 'Refund Already Reconciled',
                description:
                    result.status === 'succeeded'
                        ? 'PayMongo confirmed the refund and order totals were updated.'
                        : result.status === 'pending'
                          ? result.requiresReference ? 'The outcome is unconfirmed. Find the refund ID in PayMongo and use Verify Pending Refund. The hold remains in place.' : 'PayMongo is still processing this refund.'
                          : 'Pending refund status was reconciled.',
            });
            setRefreshTrigger(v => v + 1);
            return true;
        } catch (error) {
            toast({
                title: 'Reconciliation Failed',
                description: error instanceof Error ? error.message : 'Unable to reconcile refund.',
                variant: 'destructive',
            });
            return false;
        }
    };

    const handleConfirmStockReturn = async (orderId: string, notes?: string) => {
        try {
            const user = auth?.currentUser;
            if (!user) throw new Error('Please sign in again.');
            const idToken = await user.getIdToken();
            const result = await confirmOrderPhysicalStockReturn({ orderId, idToken, notes });
            if (!result.success) throw new Error(result.error);
            toast({
                title: 'Physical Stock Restored',
                description: `Physical return confirmed for order ${orderId.slice(0, 8)}. Warehouse stock has been restored.`,
            });
            setRefreshTrigger(v => v + 1);
            return true;
        } catch (error) {
            console.error('Confirm physical stock return error:', error);
            toast({
                title: 'Stock Return Failed',
                description: error instanceof Error ? error.message : 'Unable to confirm physical stock return.',
                variant: 'destructive',
            });
            return false;
        }
    };

    const handleSweepExpiredOrders = async () => {
        setIsSweepingExpired(true);
        try {
            const user = auth?.currentUser;
            if (!user) throw new Error('Please sign in again.');
            const result = await sweepExpiredPendingOrders(await user.getIdToken());
            if (!result.success) throw new Error(result.error);
            toast({
                title: 'Expiration Sweep Complete',
                description:
                    result.cancelledCount > 0
                        ? `Auto-cancelled ${result.cancelledCount} expired unpaid online order(s) and restored stock.`
                        : `Scanned ${result.scannedCount ?? 0} pending order(s); no expired online holds found.`,
            });
            setRefreshTrigger(v => v + 1);
            return result.cancelledCount;
        } catch (error) {
            toast({
                title: 'Sweep Failed',
                description: error instanceof Error ? error.message : 'Unable to sweep expired orders.',
                variant: 'destructive',
            });
            return 0;
        } finally {
            setIsSweepingExpired(false);
        }
    };

    const handleClearAllOrders = async (): Promise<boolean> => {
        try {
            const user = auth?.currentUser;
            if (!user) throw new Error('Please sign in again.');
            const idToken = await user.getIdToken();
            const result = await clearAllOrders({ idToken });
            if (!result.success) throw new Error(result.error);
            toast({
                title: 'Orders Purged',
                description: `Successfully removed all ${result.count ?? 0} order(s) and reservation(s) from the system.`,
            });
            setRefreshTrigger(v => v + 1);
            return true;
        } catch (error) {
            console.error('Clear all orders failed:', error);
            toast({
                title: 'Purge Failed',
                description: error instanceof Error ? error.message : 'Unable to clear orders.',
                variant: 'destructive',
            });
            return false;
        }
    };

    const stats = useMemo(() => {
        return deriveOrdersStats(stageCounts, totalCount);
    }, [stageCounts, totalCount]);

    const loadMoreOrders = useCallback(() => {
        if (!nextCursor) return;
        fetchPage({ cursor: nextCursor, append: true });
    }, [nextCursor, fetchPage]);

    return {
        orders,
        ordersLoading,
        hasMoreOrders: Boolean(nextCursor),
        loadMoreOrders,
        isSweepingExpired,
        handleReservationAction,
        handleUpdateOrder,
        handleUpdateOrderPaymentStatus,
        handleUpdateFulfillmentStage,
        handleConfirmStockReturn,
        handleRefundOrder,
        handleReconcileRefund,
        handleSweepExpiredOrders,
        handleClearAllOrders,
        stats,
    };
}
