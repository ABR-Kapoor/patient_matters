import React, { useState, useCallback } from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity, ActivityIndicator, Image, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Bell, CheckCircle2, CheckCheck, Pill } from 'lucide-react-native';
import { useRouter, Stack, useFocusEffect } from 'expo-router';
import { DoctorAvatar } from '../../components/DoctorAvatar';
import { MedicineIcon3D } from '../../components/MedicineIcon3D';
import { useNotificationFeed } from '../../components/NotificationFeedProvider';
import { toMobileNotificationHref } from '../../lib/notificationRoute';

const COLORS = {
  primary: '#048256',
  primaryLight: '#EDF7E3',
  text: '#030315',
  background: '#F2F1F0',
  white: '#FFFFFF',
  gray: '#4B5563',
  lightGray: '#E5E7EB',
  danger: '#EF4444',
  dangerLight: '#FEE2E2',
};

const FONTS = {
  regular: 'DMSans_400Regular',
  medium: 'DMSans_500Medium',
  semiBold: 'DMSans_600SemiBold',
  bold: 'DMSans_700Bold',
};

const formatTime = (value?: string | null) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const diffMs = Date.now() - date.getTime();
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
};

export default function NotificationsPage() {
  const router = useRouter();
  const { notifications, unreadCount, loading, refresh, markAsRead } = useNotificationFeed();
  const [refreshing, setRefreshing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['bottom', 'left', 'right']}>
      <Stack.Screen options={{ title: 'Notifications', headerRight: () => null }} />

      {/* Sub-header below navbar: "All notification" on left, "Mark all as read" on right */}
      <View style={styles.subHeaderBar}>
        <Text style={styles.subHeaderTitle}>All notification</Text>
        {notifications.length > 0 && (
          <TouchableOpacity 
            onPress={() => markAsRead(null, true)} 
            disabled={unreadCount === 0}
            style={[styles.markAllButton, unreadCount === 0 && { opacity: 0.4 }]}
            activeOpacity={0.7}
          >
            <CheckCheck size={16} color={COLORS.primary} style={{ marginRight: 5 }} />
            <Text style={styles.markAllButtonText}>Mark all as read</Text>
          </TouchableOpacity>
        )}
      </View>

      <ScrollView 
        contentContainerStyle={styles.scrollContent} 
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[COLORS.primary]} />
        }
      >
        {notifications.length === 0 ? (
          <View style={styles.emptyState}>
            <Bell size={32} color={COLORS.primary} />
            <Text style={styles.emptyTitle}>All caught up!</Text>
            <Text style={styles.emptySubtitle}>You have no new notifications.</Text>
          </View>
        ) : (
          notifications.map(notification => {
            let meta = notification.metadata;
            if (typeof meta === 'string') {
              try { meta = JSON.parse(meta); } catch {}
            }
            if (typeof meta === 'string') {
              try { meta = JSON.parse(meta); } catch {}
            }
            const isApt = notification.type === 'appointment' || Boolean(meta?.did) || String(notification.title || '').toLowerCase().includes('appointment');
            const isMed =
              notification.type === 'reminder' ||
              Boolean(meta?.medicine_name) ||
              /medicine|dose|medication|reminder/i.test(
                `${notification.title || ''} ${notification.body || notification.message || ''}`
              );
            // Broadcasts (admin announcements) keep their own attached image.
            const isBroadcast = meta?.kind === 'admin_push';
            const notificationImage = notification.image_url || meta?.image_url || null;
            // The doctor's photo is only meaningful once the doctor has confirmed
            // the consultation — other appointment updates show no avatar.
            const metaStatus = String(meta?.status || '').toLowerCase();
            const isConfirmedConsultation =
              !isBroadcast &&
              (metaStatus === 'confirmed' ||
                (isApt && /confirmed/i.test(String(notification.title || ''))));
            const doctorPic = notificationImage || meta?.avatar_url || null;
            const doctorSeed = notification.doctor_name || meta?.doctor_name || meta?.did || 'Doctor';

            return (
              <TouchableOpacity 
                key={notification.notification_id} 
                style={[styles.notificationCard, !notification.is_read && styles.unreadCard]}
                onPress={() => {
                  if (!notification.is_read) {
                    void markAsRead(notification.notification_id);
                  }
                  const href = toMobileNotificationHref(notification.action_url);
                  if (href) router.push(href);
                }}
                activeOpacity={0.85}
              >
                <View style={styles.avatarContainer}>
                  {isConfirmedConsultation ? (
                    <DoctorAvatar
                      key={notification.notification_id + (doctorPic || '')}
                      uri={doctorPic}
                      seed={doctorSeed}
                      style={styles.avatar}
                    />
                  ) : isBroadcast && notificationImage ? (
                    <Image source={{ uri: notificationImage }} style={styles.avatar} />
                  ) : (
                    <View style={styles.avatarPlaceholder}>
                      {isMed ? (
                        <MedicineIcon3D size={28} />
                      ) : (
                        <Text style={styles.avatarText}>{(notification.title || 'N').charAt(0).toUpperCase()}</Text>
                      )}
                    </View>
                  )}
                </View>
                
                <View style={styles.notificationContent}>
                  <Text style={[styles.notificationTitle, !notification.is_read && styles.unreadText]} numberOfLines={1}>
                    {notification.title || 'Notification'}
                  </Text>
                  <Text style={styles.notificationMessage} numberOfLines={2}>
                    {notification.body || notification.message || 'No details provided'}
                  </Text>
                </View>

                <View style={styles.rightSide}>
                  <Text style={styles.notificationTime}>
                    {formatTime(notification.created_at)}
                  </Text>
                  <View style={styles.statusIcon}>
                    {notification.is_read ? (
                      <CheckCircle2 size={18} color={COLORS.primary} />
                    ) : (
                      <View style={styles.unreadDot} />
                    )}
                  </View>
                </View>
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  subHeaderBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 4,
  },
  subHeaderTitle: {
    fontSize: 14,
    fontFamily: FONTS.medium,
    color: COLORS.gray,
  },
  markAllButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 8,
  },
  markAllButtonText: {
    color: COLORS.primary,
    fontSize: 13,
    fontFamily: FONTS.bold,
  },
  scrollContent: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 120 },
  emptyState: { 
    alignItems: 'center', 
    justifyContent: 'center',
    padding: 32, 
    marginTop: 16,
    borderWidth: 1,
    borderColor: COLORS.lightGray,
    borderRadius: 16,
    backgroundColor: COLORS.white,
  },
  emptyTitle: { fontSize: 18, fontFamily: FONTS.bold, color: COLORS.text, marginTop: 12, marginBottom: 4 },
  emptySubtitle: { fontSize: 14, color: COLORS.gray, fontFamily: FONTS.regular, textAlign: 'center' },
  
  notificationCard: { 
    flexDirection: 'row', 
    backgroundColor: COLORS.white, 
    paddingVertical: 14, 
    paddingHorizontal: 14, 
    marginBottom: 12, 
    borderRadius: 16, 
    borderWidth: 1,
    borderColor: '#CBD5E1',
    alignItems: 'center' 
  },
  unreadCard: { 
    backgroundColor: '#F7FCF3', 
    borderColor: '#9FD37F',
  },
  
  avatarContainer: { marginRight: 12 },
  avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: COLORS.lightGray },
  avatarPlaceholder: { width: 48, height: 48, borderRadius: 24, backgroundColor: COLORS.primaryLight, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 18, fontFamily: FONTS.bold, color: COLORS.primary },
  
  notificationContent: { flex: 1, justifyContent: 'center', paddingRight: 10 },
  notificationTitle: { fontSize: 15, fontFamily: FONTS.medium, color: COLORS.text, marginBottom: 3 },
  unreadText: { fontFamily: FONTS.bold },
  notificationMessage: { fontSize: 13, color: COLORS.gray, fontFamily: FONTS.regular, lineHeight: 18 },
  
  rightSide: { alignItems: 'flex-end', justifyContent: 'space-between', height: 48 },
  notificationTime: { fontSize: 11, color: COLORS.gray, fontFamily: FONTS.regular },
  statusIcon: { marginTop: 'auto', marginBottom: 2 },
  unreadDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: COLORS.primary },
});




