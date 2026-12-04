import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Image,
  Keyboard,
  Linking,
  Modal,
  TouchableWithoutFeedback,
  Alert,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter, Stack } from 'expo-router';
import {
  Send,
  Video,
  Phone,
  MessageSquare,
  CheckCheck,
  Clock,
  AlertCircle,
  FileText,
  User,
  RefreshCw,
  ChevronRight,
  ShieldCheck,
  AlertTriangle,
  X,
} from 'lucide-react-native';
import { useAuthToken, usePatientIdentity } from '../../../hooks/stubs';
import { fetchWithAuth } from '../../../lib/fetchWithAuth';
import { DoctorAvatar } from '../../../components/DoctorAvatar';
import { useCall } from '../../../components/CallProvider';

const COLORS = {
  primary: '#048256',
  primaryLight: '#EDF7E3',
  text: '#030315',
  background: '#F9FAFB',
  white: '#FFFFFF',
  gray: '#6B7280',
  lightGray: '#E5E7EB',
  bubblePatient: '#048256',
  bubbleDoctor: '#FFFFFF',
  danger: '#EF4444',
};

const FONTS = {
  regular: 'DMSans_400Regular',
  medium: 'DMSans_500Medium',
  semiBold: 'DMSans_600SemiBold',
  bold: 'DMSans_700Bold',
};

const QUICK_TAGS = [
  'Hello Doctor 👋',
  'I am ready for the consultation',
  'Running 5 mins late',
  'I have uploaded my symptoms/reports',
];

interface ChatMessage {
  message_id: string;
  aid: string;
  sender_uid: string;
  sender_role: 'patient' | 'doctor';
  sender_name?: string;
  content: string;
  media_url?: string | null;
  created_at: string;
  read_at?: string | null;
  status?: 'sending' | 'sent';
}

export default function AppointmentChatScreen() {
  const insets = useSafeAreaInsets();
  const { aid } = useLocalSearchParams();
  const router = useRouter();
  const token = useAuthToken();
  const { data: identity } = usePatientIdentity(token);
  const { session, startCall } = useCall();

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [startingCall, setStartingCall] = useState(false);
  const [loading, setLoading] = useState(true);
  const [inputContent, setInputContent] = useState('');
  const [appointmentInfo, setAppointmentInfo] = useState<any>(null);
  const [canChat, setCanChat] = useState(false);
  const [chatArchived, setChatArchived] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');

  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);

  const [isCallSheetVisible, setIsCallSheetVisible] = useState(false);
  const [modeStep, setModeStep] = useState<'menu' | 'confirm_mode'>('menu');
  const [changingMode, setChangingMode] = useState(false);
  const [modeTarget, setModeTarget] = useState<'online' | 'offline'>('offline');
  const [dismissedRequestId, setDismissedRequestId] = useState<string | null>(null);

  const currentMode: 'online' | 'offline' = (appointmentInfo?.mode === 'offline' || appointmentInfo?.mode === 'in_person') ? 'offline' : 'online';

  const pendingDoctorRequest = React.useMemo(() => {
    if (dismissedRequestId) return null;
    const reqMsg = [...messages].reverse().find(
      (m) =>
        m.sender_role === 'doctor' &&
        (m.content.includes('has requested to change the consultation mode') ||
         m.content.includes('[MODE_CHANGE_REQUESTED'))
    );
    if (!reqMsg) return null;
    const wantsOnline = reqMsg.content.toLowerCase().includes('online');
    const targetMode: 'online' | 'offline' = wantsOnline ? 'online' : 'offline';
    if (targetMode === currentMode) return null;
    return { id: reqMsg.message_id, targetMode };
  }, [messages, currentMode, dismissedRequestId]);

  const handleConfirmModeChange = async (target: 'online' | 'offline') => {
    if (!aid || !token || changingMode) return;
    setChangingMode(true);
    try {
      const res = await fetchWithAuth(`/api/appointments/${aid}/mode`, token, {
        method: 'POST',
        body: JSON.stringify({ action: 'confirm', targetMode: target }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        setAppointmentInfo((prev: any) => ({
          ...prev,
          mode: target,
        }));
        setIsCallSheetVisible(false);
        setModeStep('menu');
        Alert.alert(
          'Mode Updated',
          `Consultation mode successfully switched to ${target === 'online' ? 'Online Video' : 'In-Clinic (Offline)'}.`
        );
        void fetchMessages(false);
      } else {
        Alert.alert('Error', data?.error || 'Failed to update consultation mode.');
      }
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Network error updating mode.');
    } finally {
      setChangingMode(false);
    }
  };

  useEffect(() => {
    const showSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      () => setIsKeyboardVisible(true)
    );
    const hideSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      () => setIsKeyboardVisible(false)
    );
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const flatListRef = useRef<FlatList>(null);
  const pollTimerRef = useRef<NodeJS.Timeout | null>(null);

  const fetchMessages = useCallback(async (isInitial = false) => {
    if (!aid || !token) return;
    try {
      const res = await fetchWithAuth(`/api/appointments/${aid}/messages`, token);
      const data = await res.json();
      if (res.status === 403 && data?.error === 'CHAT_ARCHIVED') {
        if (pollTimerRef.current) {
          clearInterval(pollTimerRef.current);
          pollTimerRef.current = null;
        }
        setChatArchived(true);
        setCanChat(false);
        setStatusMessage(
          data?.message ||
            'This consultation chat has been archived and is no longer available.'
        );
        return;
      }
      if (data?.success) {
        setChatArchived(false);
        const serverMessages: ChatMessage[] = data.messages || [];
        setMessages((prev) => {
          // Keep optimistic messages that haven't been reconciled yet
          const pendingOptimistic = prev.filter(
            (p) =>
              p.status === 'sending' &&
              !serverMessages.some(
                (s) =>
                  s.message_id === p.message_id ||
                  (s.content === p.content &&
                    Math.abs(
                      new Date(s.created_at).getTime() - new Date(p.created_at).getTime()
                    ) < 10000)
              )
          );
          return [...serverMessages, ...pendingOptimistic];
        });

        setAppointmentInfo(data.appointment || null);
        setCanChat(!!data.canChat);
        if (!data.canChat) {
          setStatusMessage(
            `Chat will be unlocked as soon as the doctor confirms the appointment (Status: ${data.appointmentStatus}).`
          );
        }
      }
    } catch (err) {
      console.warn('Failed to fetch messages:', err);
    } finally {
      if (isInitial) setLoading(false);
    }
  }, [aid, token]);

  // Initial fetch and real-time polling (simulating WebSocket fallback across devices)
  useEffect(() => {
    void fetchMessages(true);
    pollTimerRef.current = setInterval(() => {
      void fetchMessages(false);
    }, 2500);

    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, [fetchMessages]);

  const handleSend = async (textToSend?: string) => {
    const text = (textToSend || inputContent).trim();
    if (!text || !aid || !token) return;

    // Clear input immediately so user experience is snappy
    setInputContent('');

    // Instant optimistic message - displayed IMMEDIATELY without delay
    const tempId = `temp_${Date.now()}`;
    const optimisticMessage: ChatMessage = {
      message_id: tempId,
      aid: String(aid),
      sender_uid: identity?.uid || 'me',
      sender_role: 'patient',
      sender_name: identity?.name || 'You',
      content: text,
      created_at: new Date().toISOString(),
      status: 'sending',
    };

    setMessages((prev) => [...prev, optimisticMessage]);

    // Instantly scroll down so the message is visible right away
    requestAnimationFrame(() => {
      flatListRef.current?.scrollToEnd({ animated: true });
    });

    try {
      const res = await fetchWithAuth(`/api/appointments/${aid}/messages`, token, {
        method: 'POST',
        body: JSON.stringify({ content: text }),
      });
      const data = await res.json();
      if (data?.success && data.message) {
        setMessages((prev) =>
          prev.map((m) => (m.message_id === tempId ? { ...data.message, status: 'sent' } : m))
        );
      } else {
        setMessages((prev) =>
          prev.map((m) => (m.message_id === tempId ? { ...m, status: 'sent' } : m))
        );
        void fetchMessages(false);
      }
    } catch (err) {
      console.warn('Failed to send message:', err);
      setMessages((prev) =>
        prev.map((m) => (m.message_id === tempId ? { ...m, status: 'sent' } : m))
      );
    } finally {
      requestAnimationFrame(() => {
        flatListRef.current?.scrollToEnd({ animated: true });
      });
    }
  };

  const handleStartCall = async () => {
    if (!aid || startingCall) return;
    if (session?.aid === aid && session.status === 'active') {
      router.push(`/video-call/${aid}`);
      return;
    }
    setStartingCall(true);
    const started = await startCall(String(aid));
    setStartingCall(false);
    if (started) router.push(`/video-call/${aid}`);
  };

  const renderMessageItem = ({ item }: { item: ChatMessage }) => {
    const isPatient = item.sender_role === 'patient';
    const formattedTime = new Date(item.created_at).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });

    const patientImageUrl = identity?.profile_image_url || identity?.profileImageUrl || null;
    const mediaUrl = item.media_url?.trim() || '';
    const isImageAttachment =
      /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(mediaUrl) ||
      mediaUrl.startsWith('data:image/');

    return (
      <View
        style={[
          styles.messageRow,
          isPatient ? styles.messageRowRight : styles.messageRowLeft,
        ]}
      >
        {!isPatient && (
          <View style={styles.senderAvatar}>
            <DoctorAvatar
              uri={appointmentInfo?.doctorImage || appointmentInfo?.doctorAvatarUrl || null}
              seed={appointmentInfo?.doctorName || 'Dr'}
              style={{ width: 32, height: 32, borderRadius: 16 }}
            />
          </View>
        )}
        <View
          style={[
            styles.bubble,
            isPatient ? styles.bubblePatient : styles.bubbleDoctor,
          ]}
        >
          {!isPatient && (
            <Text style={styles.doctorSenderTitle}>
              {appointmentInfo?.doctorName || 'Doctor'}
            </Text>
          )}
          {mediaUrl ? (
            isImageAttachment ? (
              <TouchableOpacity
                onPress={() => Linking.openURL(mediaUrl)}
                activeOpacity={0.9}
                accessibilityLabel="Open image attachment"
              >
                <Image
                  source={{ uri: mediaUrl }}
                  style={styles.messageImage}
                  resizeMode="cover"
                />
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                onPress={() => Linking.openURL(mediaUrl)}
                activeOpacity={0.8}
                style={styles.attachmentRow}
              >
                <FileText size={16} color={isPatient ? '#fff' : COLORS.primary} />
                <Text
                  style={[
                    styles.attachmentText,
                    isPatient ? styles.bubbleTextPatient : styles.bubbleTextDoctor,
                  ]}
                >
                  View attachment
                </Text>
              </TouchableOpacity>
            )
          ) : null}
          {item.content ? (
            <Text
              style={[
                styles.bubbleText,
                isPatient ? styles.bubbleTextPatient : styles.bubbleTextDoctor,
                mediaUrl ? { marginTop: 6 } : null,
              ]}
            >
              {item.content}
            </Text>
          ) : null}
          <View style={styles.bubbleMeta}>
            <Text
              style={[
                styles.bubbleTime,
                isPatient ? styles.bubbleTimePatient : styles.bubbleTimeDoctor,
              ]}
            >
              {formattedTime}
            </Text>
            {isPatient && (
              <CheckCheck
                size={14}
                color={item.read_at ? '#38BDF8' : 'rgba(255,255,255,0.7)'}
                style={{
                  marginLeft: 4,
                  opacity: item.status === 'sending' ? 0.5 : 1,
                }}
              />
            )}
          </View>
        </View>
        {isPatient && (
          <View style={styles.senderAvatar}>
            {patientImageUrl ? (
              <Image
                source={{ uri: patientImageUrl }}
                style={{ width: 32, height: 32, borderRadius: 16 }}
                accessibilityLabel="Patient profile photo"
              />
            ) : (
              <View style={styles.patientAvatarPlaceholder}>
                <User size={16} color={COLORS.gray} />
              </View>
            )}
          </View>
        )}
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <Stack.Screen options={{ headerShown: false }} />

      {/* Rapido-Style Header */}
      <View style={styles.header}>
        {/* Doctor Profile Image */}
        <View style={styles.avatarContainer}>
          <DoctorAvatar
            uri={appointmentInfo?.doctorAvatarUrl || appointmentInfo?.doctorImage || null}
            seed={appointmentInfo?.doctorId || appointmentInfo?.doctorName || 'doctor'}
            style={styles.headerAvatar}
          />
          <View
            style={[
              styles.avatarStatusBadge,
              { backgroundColor: chatArchived ? '#9CA3AF' : canChat ? '#10B981' : '#F59E0B' },
            ]}
          />
        </View>

        <View style={styles.headerInfo}>
          <Text style={styles.doctorName} numberOfLines={1}>
            {appointmentInfo?.doctorName || 'Your Doctor'}
          </Text>
          <View style={styles.statusIndicatorRow}>
            <Text style={styles.headerSubtitle}>
              {chatArchived
                ? 'Conversation Archived'
                : appointmentInfo?.appointmentStatus === 'in_progress' || appointmentInfo?.status === 'in_progress'
                ? 'In Progress'
                : canChat
                ? 'Consultation Confirmed'
                : 'Waiting Confirmation'}
            </Text>
          </View>
        </View>

        <TouchableOpacity
          style={[styles.callActionButton, (startingCall || chatArchived) && { opacity: 0.5 }]}
          onPress={() => {
            if (chatArchived) return;
            setModeStep('menu');
            setIsCallSheetVisible(true);
          }}
          activeOpacity={0.8}
          accessibilityLabel="Consultation and Call Options"
          disabled={startingCall || chatArchived}
        >
          {startingCall ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Phone size={16} color="#FFFFFF" />
          )}
          <Text style={styles.callActionText}>
            {session?.aid === aid && session.status === 'active' ? 'Rejoin' : 'Call'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Floating banner when Doctor requested mode change requiring patient confirmation */}
      {pendingDoctorRequest && (
        <View style={styles.floatingRequestBanner}>
          <View style={styles.floatingRequestIconWrapper}>
            <AlertTriangle size={18} color="#B45309" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.floatingRequestTitle}>Doctor Requested Mode Change</Text>
            <Text style={styles.floatingRequestBody}>
              Dr. requested switching to {pendingDoctorRequest.targetMode === 'online' ? 'Online Video' : 'In-Clinic (Offline)'}. Patient confirmation required.
            </Text>
            <View style={styles.floatingRequestActionRow}>
              <TouchableOpacity
                style={styles.floatingConfirmButton}
                onPress={() => void handleConfirmModeChange(pendingDoctorRequest.targetMode)}
                disabled={changingMode}
                activeOpacity={0.8}
              >
                {changingMode ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.floatingConfirmText}>Confirm & Switch</Text>
                )}
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.floatingDismissButton}
                onPress={() => setDismissedRequestId(pendingDoctorRequest.id)}
                activeOpacity={0.8}
              >
                <Text style={styles.floatingDismissText}>Dismiss</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      )}

      {/* Body Area */}
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? insets.top : 0}
        style={{ flex: 1 }}
      >
        {loading ? (
          <View style={styles.centerContainer}>
            <ActivityIndicator size="large" color={COLORS.primary} />
            <Text style={styles.loadingText}>Loading conversation...</Text>
          </View>
        ) : chatArchived ? (
          <View style={styles.lockedContainer}>
            <View style={styles.lockIconCircle}>
              <ShieldCheck size={36} color={COLORS.primary} />
            </View>
            <Text style={styles.lockedTitle}>Conversation Archived</Text>
            <Text style={styles.lockedSubtitle}>
              {statusMessage ||
                'This consultation chat has been archived and is no longer available.'}
            </Text>
          </View>
        ) : !canChat ? (
          <View style={styles.lockedContainer}>
            <View style={styles.lockIconCircle}>
              <Clock size={36} color="#F59E0B" />
            </View>
            <Text style={styles.lockedTitle}>Appointment Pending Confirmation</Text>
            <Text style={styles.lockedSubtitle}>
              {statusMessage ||
                'Real-time chat and calling will be activated as soon as the doctor confirms your appointment slot.'}
            </Text>
          </View>
        ) : (
          <View style={{ flex: 1 }}>
            <FlatList
              ref={flatListRef}
              data={messages}
              keyExtractor={(item) => item.message_id}
              renderItem={renderMessageItem}
              contentContainerStyle={styles.listContent}
              keyboardShouldPersistTaps="handled"
              onContentSizeChange={() =>
                flatListRef.current?.scrollToEnd({ animated: true })
              }
              ListEmptyComponent={
                <View style={styles.emptyContainer}>
                  <View style={styles.emptyIconCircle}>
                    <MessageSquare size={28} color={COLORS.primary} />
                  </View>
                  <Text style={styles.emptyTitle}>Chat directly with your doctor</Text>
                  <Text style={styles.emptySubtitle}>
                    Send messages, symptom details, or questions ahead of the call.
                  </Text>
                </View>
              }
            />

            {/* Quick Action Presets */}
            <View style={styles.quickTagsContainer}>
              <FlatList
                horizontal
                data={QUICK_TAGS}
                showsHorizontalScrollIndicator={false}
                keyExtractor={(item) => item}
                renderItem={({ item }) => (
                  <TouchableOpacity
                    style={styles.quickTag}
                    onPress={() => handleSend(item)}
                    activeOpacity={0.7}
                  >
                    <Text style={styles.quickTagText}>{item}</Text>
                  </TouchableOpacity>
                )}
                contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}
              />
            </View>

            {/* Bottom Input Row */}
            <View
              style={[
                styles.inputBar,
                {
                  paddingBottom: isKeyboardVisible
                    ? 8
                    : insets.bottom > 0
                    ? insets.bottom + 4
                    : 10,
                },
              ]}
            >
              <TextInput
                style={styles.textInput}
                placeholder="Type a message..."
                placeholderTextColor={COLORS.gray}
                value={inputContent}
                onChangeText={setInputContent}
                multiline
                maxLength={1000}
              />
              <TouchableOpacity
                style={[
                  styles.sendButton,
                  !inputContent.trim() && styles.sendButtonDisabled,
                ]}
                onPress={() => handleSend()}
                disabled={!inputContent.trim()}
                activeOpacity={0.8}
              >
                <Send size={18} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
          </View>
        )}
      </KeyboardAvoidingView>

      {/* Rapido-Style Consultation & Call Bottom Sheet */}
      <Modal
        visible={isCallSheetVisible}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setIsCallSheetVisible(false)}
      >
        <TouchableWithoutFeedback onPress={() => setIsCallSheetVisible(false)}>
          <View style={styles.modalBackdrop}>
            <TouchableWithoutFeedback onPress={(e) => e.stopPropagation()}>
              <View style={[styles.rapidoSheetContainer, { paddingBottom: Math.max(insets.bottom, 16) + 16 }]}>
                {/* Drag Handle Bar */}
                <View style={styles.rapidoGrabHandle} />

                {modeStep === 'menu' ? (
                  <>
                    {/* Header */}
                    <View style={styles.rapidoHeaderRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.rapidoSheetTitle}>Consultation Options</Text>
                        <Text style={styles.rapidoSheetSubtitle}>
                          {appointmentInfo?.doctorName || 'Doctor'}
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.rapidoModeBadge,
                          {
                            backgroundColor:
                              currentMode === 'online' ? '#ECFDF5' : '#EFF6FF',
                          },
                        ]}
                      >
                        <View
                          style={[
                            styles.rapidoModeDot,
                            {
                              backgroundColor:
                                currentMode === 'online' ? '#10B981' : '#3B82F6',
                            },
                          ]}
                        />
                        <Text
                          style={[
                            styles.rapidoModeText,
                            {
                              color:
                                currentMode === 'online' ? '#047857' : '#1D4ED8',
                            },
                          ]}
                        >
                          {currentMode === 'online'
                            ? 'Online Video'
                            : 'In-Clinic (Offline)'}
                        </Text>
                      </View>
                    </View>

                    {/* Option 1: Call Doctor */}
                    <TouchableOpacity
                      style={styles.rapidoOptionCard}
                      onPress={() => {
                        setIsCallSheetVisible(false);
                        void handleStartCall();
                      }}
                      activeOpacity={0.7}
                    >
                      <View
                        style={[
                          styles.rapidoOptionIconCircle,
                          { backgroundColor: COLORS.primaryLight },
                        ]}
                      >
                        <Video size={20} color={COLORS.primary} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.rapidoOptionTitle}>
                          {session?.aid === aid && session.status === 'active'
                            ? 'Rejoin Video Call'
                            : 'Call Doctor'}
                        </Text>
                        <Text style={styles.rapidoOptionSubtitle}>
                          Start instant video/audio consultation with doctor
                        </Text>
                      </View>
                      <ChevronRight size={18} color="#94A3B8" />
                    </TouchableOpacity>

                    {/* Option 2: Change Consultation */}
                    <TouchableOpacity
                      style={styles.rapidoOptionCard}
                      onPress={() => {
                        setModeTarget(currentMode === 'online' ? 'offline' : 'online');
                        setModeStep('confirm_mode');
                      }}
                      activeOpacity={0.7}
                    >
                      <View
                        style={[
                          styles.rapidoOptionIconCircle,
                          { backgroundColor: '#FEF3C7' },
                        ]}
                      >
                        <RefreshCw size={20} color="#D97706" />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.rapidoOptionTitle}>Change Consultation</Text>
                        <Text style={styles.rapidoOptionSubtitle}>
                          Switch mode to{' '}
                          {currentMode === 'online'
                            ? 'In-Clinic (Offline)'
                            : 'Online Video'}
                        </Text>
                      </View>
                      <ChevronRight size={18} color="#94A3B8" />
                    </TouchableOpacity>

                    {/* Option 3: Cancel */}
                    <TouchableOpacity
                      style={styles.rapidoCancelButton}
                      onPress={() => setIsCallSheetVisible(false)}
                      activeOpacity={0.8}
                    >
                      <Text style={styles.rapidoCancelButtonText}>Cancel</Text>
                    </TouchableOpacity>
                  </>
                ) : (
                  /* Mode Confirmation Step */
                  <View style={styles.confirmationStepContainer}>
                    <View style={styles.confirmationIconCircle}>
                      <ShieldCheck size={32} color={COLORS.primary} />
                    </View>
                    <Text style={styles.confirmationHeading}>
                      Confirm Mode Change
                    </Text>
                    <Text style={styles.confirmationPrompt}>
                      Are you sure you want to change your consultation mode from{' '}
                      <Text style={{ fontFamily: FONTS.bold, color: COLORS.text }}>
                        {currentMode === 'online' ? 'Online Video' : 'In-Clinic'}
                      </Text>{' '}
                      to{' '}
                      <Text style={{ fontFamily: FONTS.bold, color: COLORS.primary }}>
                        {modeTarget === 'online' ? 'Online Video' : 'In-Clinic (Offline)'}
                      </Text>
                      ?
                    </Text>

                    <View style={styles.confirmationNoticeBox}>
                      <AlertCircle size={16} color="#B45309" style={{ marginTop: 2, marginRight: 8 }} />
                      <Text style={styles.confirmationNoticeText}>
                        Without your confirmation, consultation mode will not be changed.
                      </Text>
                    </View>

                    <TouchableOpacity
                      style={styles.confirmActionButton}
                      onPress={() => void handleConfirmModeChange(modeTarget)}
                      disabled={changingMode}
                      activeOpacity={0.8}
                    >
                      {changingMode ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <Text style={styles.confirmActionButtonText}>
                          Confirm & Switch to{' '}
                          {modeTarget === 'online' ? 'Online Video' : 'In-Clinic'}
                        </Text>
                      )}
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.keepModeButton}
                      onPress={() => setModeStep('menu')}
                      disabled={changingMode}
                    >
                      <Text style={styles.keepModeButtonText}>
                        Keep {currentMode === 'online' ? 'Online Video' : 'In-Clinic'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            </TouchableWithoutFeedback>
          </View>
        </TouchableWithoutFeedback>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: COLORS.white,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.lightGray,
  },
  avatarContainer: {
    position: 'relative',
    marginRight: 12,
  },
  headerAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: COLORS.primaryLight,
  },
  avatarStatusBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  headerInfo: {
    flex: 1,
  },
  doctorName: {
    fontSize: 16,
    fontFamily: FONTS.bold,
    color: COLORS.text,
  },
  statusIndicatorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
  },
  onlineDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 6,
  },
  headerSubtitle: {
    fontSize: 12,
    fontFamily: FONTS.medium,
    color: COLORS.gray,
  },
  callActionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.primary,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
    marginLeft: 8,
  },
  callActionText: {
    color: '#FFFFFF',
    fontFamily: FONTS.bold,
    fontSize: 13,
    marginLeft: 6,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 14,
    fontFamily: FONTS.medium,
    color: COLORS.gray,
  },
  lockedContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
  },
  lockIconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#FEF3C7',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 20,
  },
  lockedTitle: {
    fontSize: 18,
    fontFamily: FONTS.bold,
    color: COLORS.text,
    textAlign: 'center',
    marginBottom: 8,
  },
  lockedSubtitle: {
    fontSize: 14,
    fontFamily: FONTS.regular,
    color: COLORS.gray,
    textAlign: 'center',
    lineHeight: 22,
  },
  listContent: {
    padding: 16,
    paddingBottom: 8,
    flexGrow: 1,
  },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
    paddingHorizontal: 24,
  },
  emptyIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: COLORS.primaryLight,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 16,
    fontFamily: FONTS.bold,
    color: COLORS.text,
    textAlign: 'center',
    marginBottom: 6,
  },
  emptySubtitle: {
    fontSize: 13,
    fontFamily: FONTS.regular,
    color: COLORS.gray,
    textAlign: 'center',
    lineHeight: 20,
  },
  messageRow: {
    flexDirection: 'row',
    marginBottom: 12,
    alignItems: 'flex-end',
  },
  messageRowLeft: {
    justifyContent: 'flex-start',
  },
  messageRowRight: {
    justifyContent: 'flex-end',
  },
  senderAvatar: {
    marginRight: 8,
    marginLeft: 8,
    marginBottom: 4,
  },
  patientAvatarPlaceholder: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.lightGray,
    justifyContent: 'center',
    alignItems: 'center',
  },
  bubble: {
    maxWidth: '78%',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 1,
  },
  bubblePatient: {
    backgroundColor: COLORS.bubblePatient,
    borderBottomRightRadius: 4,
  },
  bubbleDoctor: {
    backgroundColor: COLORS.bubbleDoctor,
    borderBottomLeftRadius: 4,
    borderWidth: 1,
    borderColor: COLORS.lightGray,
  },
  doctorSenderTitle: {
    fontSize: 11,
    fontFamily: FONTS.bold,
    color: COLORS.primary,
    marginBottom: 4,
  },
  bubbleText: {
    fontSize: 14,
    fontFamily: FONTS.regular,
    lineHeight: 20,
  },
  bubbleTextPatient: {
    color: '#FFFFFF',
  },
  bubbleTextDoctor: {
    color: COLORS.text,
  },
  messageImage: {
    width: 220,
    height: 160,
    borderRadius: 10,
    backgroundColor: '#E5E7EB',
  },
  attachmentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  attachmentText: {
    fontSize: 13,
    fontFamily: FONTS.medium,
    textDecorationLine: 'underline',
  },
  bubbleMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    marginTop: 4,
  },
  bubbleTime: {
    fontSize: 10,
    fontFamily: FONTS.regular,
  },
  bubbleTimePatient: {
    color: 'rgba(255, 255, 255, 0.75)',
  },
  bubbleTimeDoctor: {
    color: COLORS.gray,
  },
  quickTagsContainer: {
    paddingVertical: 8,
    backgroundColor: COLORS.background,
  },
  quickTag: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.lightGray,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
  },
  quickTagText: {
    fontSize: 12,
    fontFamily: FONTS.medium,
    color: COLORS.text,
  },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 8,
    backgroundColor: COLORS.white,
    borderTopWidth: 1,
    borderTopColor: COLORS.lightGray,
  },
  textInput: {
    flex: 1,
    minHeight: 40,
    maxHeight: 100,
    backgroundColor: '#F3F4F6',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 14,
    fontFamily: FONTS.regular,
    color: COLORS.text,
    marginRight: 10,
  },
  sendButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: COLORS.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sendButtonDisabled: {
    backgroundColor: '#9CA3AF',
  },
  // Floating Doctor Request Banner
  floatingRequestBanner: {
    flexDirection: 'row',
    backgroundColor: '#FFFBEB',
    borderBottomWidth: 1,
    borderBottomColor: '#FDE68A',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  floatingRequestIconWrapper: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#FEF3C7',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
    marginTop: 2,
  },
  floatingRequestTitle: {
    fontSize: 13,
    fontFamily: FONTS.bold,
    color: '#92400E',
    marginBottom: 2,
  },
  floatingRequestBody: {
    fontSize: 12,
    fontFamily: FONTS.regular,
    color: '#B45309',
    lineHeight: 17,
  },
  floatingRequestActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
  },
  floatingConfirmButton: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
  },
  floatingConfirmText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontFamily: FONTS.bold,
  },
  floatingDismissButton: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
  },
  floatingDismissText: {
    color: '#64748B',
    fontSize: 12,
    fontFamily: FONTS.medium,
  },
  // Rapido Bottom Sheet Styles
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'flex-end',
  },
  rapidoSheetContainer: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'ios' ? 36 : 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.1,
    shadowRadius: 10,
    elevation: 8,
  },
  rapidoGrabHandle: {
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#E2E8F0',
    alignSelf: 'center',
    marginBottom: 16,
  },
  rapidoHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 18,
  },
  rapidoSheetTitle: {
    fontSize: 18,
    fontFamily: FONTS.bold,
    color: '#0F172A',
  },
  rapidoSheetSubtitle: {
    fontSize: 13,
    fontFamily: FONTS.medium,
    color: '#64748B',
    marginTop: 2,
  },
  rapidoModeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },
  rapidoModeDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    marginRight: 6,
  },
  rapidoModeText: {
    fontSize: 12,
    fontFamily: FONTS.bold,
  },
  rapidoOptionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
  },
  rapidoOptionIconCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
  },
  rapidoOptionTitle: {
    fontSize: 15,
    fontFamily: FONTS.bold,
    color: '#0F172A',
    marginBottom: 2,
  },
  rapidoOptionSubtitle: {
    fontSize: 12,
    fontFamily: FONTS.regular,
    color: '#64748B',
  },
  rapidoCancelButton: {
    backgroundColor: '#F1F5F9',
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 4,
  },
  rapidoCancelButtonText: {
    fontSize: 15,
    fontFamily: FONTS.bold,
    color: '#475569',
  },
  confirmationStepContainer: {
    alignItems: 'center',
    paddingVertical: 8,
  },
  confirmationIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: COLORS.primaryLight,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  confirmationHeading: {
    fontSize: 18,
    fontFamily: FONTS.bold,
    color: '#0F172A',
    marginBottom: 6,
  },
  confirmationPrompt: {
    fontSize: 14,
    fontFamily: FONTS.regular,
    color: '#475569',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 16,
  },
  confirmationNoticeBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 12,
    padding: 12,
    marginBottom: 20,
    width: '100%',
  },
  confirmationNoticeText: {
    flex: 1,
    fontSize: 12,
    fontFamily: FONTS.medium,
    color: '#92400E',
    lineHeight: 18,
  },
  confirmActionButton: {
    backgroundColor: COLORS.primary,
    borderRadius: 16,
    paddingVertical: 14,
    width: '100%',
    alignItems: 'center',
    marginBottom: 10,
  },
  confirmActionButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontFamily: FONTS.bold,
  },
  keepModeButton: {
    backgroundColor: '#F1F5F9',
    borderRadius: 16,
    paddingVertical: 12,
    width: '100%',
    alignItems: 'center',
  },
  keepModeButtonText: {
    color: '#64748B',
    fontSize: 14,
    fontFamily: FONTS.medium,
  },
});
