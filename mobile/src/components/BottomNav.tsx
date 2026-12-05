import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useRouter, usePathname } from 'expo-router';
import { Home, Search, Calendar, FileText } from 'lucide-react-native';
import { COLORS, FONTS } from '@/constants/theme';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ElevenLabsVoiceOrb } from '@/components/ElevenLabsVoiceOrb';
import { useAuthToken } from '@/hooks/stubs';
import { fetchWithAuth } from '@/lib/fetchWithAuth';
import { useVoiceSearchStore } from '@/store/voiceSearchStore';

export default function BottomNav() {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const token = useAuthToken();
  const [unreadCount, setUnreadCount] = useState(0);
  const voiceVisible = useVoiceSearchStore((s) => s.visible);
  const openVoiceSearch = useVoiceSearchStore((s) => s.open);

  const isCheckingRef = React.useRef(false);

  React.useEffect(() => {
    let isMounted = true;
    const checkUnread = async () => {
      if (!token || isCheckingRef.current || pathname === '/appointments') return;
      isCheckingRef.current = true;
      try {
        const resolvedToken = typeof token === 'function' ? await token() : token;
        if (!resolvedToken || !isMounted) return;
        const res = await fetchWithAuth('/api/patient/appointments', resolvedToken);
        const data = await res.json();
        if (data?.success && Array.isArray(data.appointments) && isMounted) {
          const totalUnread = data.appointments.reduce((sum: number, apt: any) => {
            return sum + Number(apt.unread_messages_count || apt.unreadMessagesCount || 0);
          }, 0);
          setUnreadCount(totalUnread);
        }
      } catch {
        // silent
      } finally {
        isCheckingRef.current = false;
      }
    };

    const initialTimer = setTimeout(checkUnread, 1500);
    const interval = setInterval(checkUnread, 30000);
    return () => {
      isMounted = false;
      clearTimeout(initialTimer);
      clearInterval(interval);
    };
  }, [token, pathname]);

  // Hide on certain screens
  if (pathname.includes('video-call') || pathname.includes('book-appointment') || pathname.includes('chat')) {
    return null;
  }

  const navigateTo = (path: string) => {
    if (pathname !== path) {
      router.push(path as any);
    }
  };

  return (
    <View style={styles.container}>
      <View style={[styles.navBar, { paddingBottom: Math.max(insets.bottom, 14) }]}>
        <TouchableOpacity style={styles.navItem} onPress={() => navigateTo('/')}>
          <Home size={24} color={pathname === '/' ? COLORS.primary : COLORS.gray} />
          <Text style={[styles.navText, pathname === '/' && styles.activeText]}>Home</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.navItem} onPress={() => navigateTo('/find-doctors')}>
          <Search size={24} color={pathname === '/find-doctors' ? COLORS.primary : COLORS.gray} />
          <Text style={[styles.navText, pathname === '/find-doctors' && styles.activeText]}>Doctors</Text>
        </TouchableOpacity>

        <View style={styles.centerSpace} pointerEvents="none" />

        <TouchableOpacity style={styles.navItem} onPress={() => navigateTo('/appointments')}>
          <View style={{ position: 'relative' }}>
            <Calendar size={24} color={pathname === '/appointments' ? COLORS.primary : COLORS.gray} />
            {unreadCount > 0 && (
              <View style={styles.navBadge}>
                <Text style={styles.navBadgeText}>
                  {unreadCount > 99 ? '99+' : unreadCount}
                </Text>
              </View>
            )}
          </View>
          <Text style={[styles.navText, pathname === '/appointments' && styles.activeText]}>Visits</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.navItem} onPress={() => navigateTo('/prescriptions')}>
          <FileText size={24} color={pathname === '/prescriptions' ? COLORS.primary : COLORS.gray} />
          <Text style={[styles.navText, pathname === '/prescriptions' && styles.activeText]}>Records</Text>
        </TouchableOpacity>
      </View>
      
      <View style={styles.centerButtonOuter}>
        <TouchableOpacity 
          style={styles.centerButton} 
          onPress={openVoiceSearch}
          activeOpacity={0.85}
        >
          <ElevenLabsVoiceOrb size={54} isListening={voiceVisible} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'transparent',
  },
  navBar: {
    flexDirection: 'row',
    minHeight: 76,
    backgroundColor: COLORS.white,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingTop: 10,
  },
  navItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
  },
  navText: {
    fontSize: 12.5,
    fontWeight: '600',
    fontFamily: FONTS.semiBold,
    color: COLORS.gray,
    marginTop: 5,
  },
  activeText: {
    color: COLORS.primary,
    fontWeight: '700',
    fontFamily: FONTS.bold,
  },
  navBadge: {
    position: 'absolute',
    top: -4,
    right: -8,
    backgroundColor: '#EF4444',
    borderRadius: 9,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  navBadgeText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontFamily: FONTS.bold,
    fontWeight: '700',
  },
  centerSpace: {
    flex: 1.2,
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingBottom: 4,
  },
  centerButtonOuter: {
    position: 'absolute',
    top: -24,
    alignSelf: 'center',
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: COLORS.white,
    borderWidth: 2,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  centerButton: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
});
