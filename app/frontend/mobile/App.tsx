import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import { fetch as expoFetch } from 'expo/fetch';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, AppState, BackHandler, Dimensions, KeyboardAvoidingView, Modal, Platform, Pressable, SafeAreaView, ScrollView, StatusBar as NativeStatusBar, StyleSheet, Text, TextInput, View } from 'react-native';
import { MarkdownStream } from '@ronradtke/react-native-markdown-display';
import { WebView } from 'react-native-webview';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { API_URL, api } from './src/api';
import type { AccountProfile, ChatConversation, ChatMessageItem, ChatToolCall, ChatToolCallAudit, EventItem, Recurrence, TodoItem } from './src/api';
import { useUserData } from './src/hooks/useUserData';
import MapPicker, { PickedPlace } from './src/MapPicker';
import { StatisticsScreen } from './src/components/StatisticsScreen';
import { DateTimePickerSheet } from './src/components/DateTimePickerSheet';
import { PrivacyDisclosureScreen } from './src/components/PrivacyDisclosureScreen';
import { addPeriod, dateKey, getOccurrences, isOccurrence, localInput } from './src/domain/schedule';
import { green, ink } from './src/theme';
import { styles } from './src/appStyles';
type ChatMessage = { id: string; role: 'user' | 'assistant'; content: string; streaming?: boolean; toolCalls?: ChatToolCall[] };
type PickerTarget = 'startDate' | 'startTime' | 'recurrenceEnd';
type ProfileSubpage = '设置' | '账号与安全' | '昵称修改' | '手机号修改' | '邮箱绑定' | '实名认证' | '关于' | '个人信息清单' | '第三方共享清单';
type AppTab = '日历' | '待办' | '纪灵' | '我的' | '统计';
type AppRoute = { tab: AppTab; profileSubpage: ProfileSubpage | null };
const LEGAL_CONSENT_KEY = 'chronoflow-legal-consent-v1';
const CHILD_PRIVACY_CONSENT_KEY = 'chronoflow-child-privacy-consent-v1';
const AGE_GROUP_KEY = 'chronoflow-age-group-v1';
const LEGAL_POLICY_VERSION = '2.1';
const AMAP_CONSENT_KEY = 'chronoflow-amap-consent-v1';
const PRIVACY_POLICY_URL = 'https://chronocloud.top/privacy.html';
const USER_TERMS_URL = 'https://chronocloud.top/terms.html';
const MIIT_QUERY_URL = 'https://beian.miit.gov.cn/';
const APP_FILING_NUMBER = process.env.EXPO_PUBLIC_APP_FILING_NUMBER?.trim() || '';
type LegalPage = 'privacy' | 'terms' | 'filing';
const LEGAL_PAGE_URLS: Record<LegalPage, string> = { privacy: PRIVACY_POLICY_URL, terms: USER_TERMS_URL, filing: MIIT_QUERY_URL };
const LEGAL_PAGE_TITLES: Record<LegalPage, string> = { privacy: '隐私政策', terms: '用户协议', filing: '工信部备案查询' };

const addDays = (date: Date, days: number) => {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate(), date.getHours(), date.getMinutes());
  result.setDate(result.getDate() + days);
  return result;
};

const dateFromKey = (value: string) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12) : null;
};
const chatMarkdownStyles = {
  body: { color: ink, fontSize: 15, lineHeight: 23 },
  paragraph: { marginTop: 0, marginBottom: 8 },
  heading1: { color: ink, fontSize: 20, fontWeight: '700' as const, marginTop: 8, marginBottom: 8 },
  heading2: { color: ink, fontSize: 17, fontWeight: '700' as const, marginTop: 8, marginBottom: 6 },
  heading3: { color: ink, fontSize: 15, fontWeight: '700' as const, marginTop: 6, marginBottom: 5 },
  strong: { color: ink, fontWeight: '700' as const },
  link: { color: ink },
  code_inline: { color: ink, backgroundColor: '#eeeeee', fontSize: 12 },
  fence: { backgroundColor: '#f1f1f1', borderColor: '#e2e2e2', borderWidth: 1, borderRadius: 10, marginVertical: 6 },
  fence_code: { color: ink, fontSize: 12, lineHeight: 18 },
  blockquote: { borderLeftColor: '#555555', backgroundColor: '#f5f6f2' },
  bullet_list: { marginVertical: 3 },
  ordered_list: { marginVertical: 3 },
};
const cloudAuthMetaInfoHtml = `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><script src="https://o.alicdn.com/yd-cloudauth/cloudauth-cdn/jsvm_all.js" onload="try { window.ReactNativeWebView.postMessage(JSON.stringify(window.getMetaInfo())); } catch (e) { window.ReactNativeWebView.postMessage(JSON.stringify({error:'无法读取设备认证信息'})); }" onerror="window.ReactNativeWebView.postMessage(JSON.stringify({error:'实名认证组件加载失败'}))"></script></body></html>`;

function ToolbarGlyph({ name, color = '#242424' }: { name: 'history' | 'new' | 'home' | 'stats' | 'todo' | 'chat' | 'profile'; color?: string }) {
  const stroke = color;
  if (name === 'history') return <View style={{ width: 21, height: 18, justifyContent: 'space-between', paddingVertical: 2 }}><View style={{ height: 2, width: 19, borderRadius: 2, backgroundColor: stroke }} /><View style={{ height: 2, width: 19, borderRadius: 2, backgroundColor: stroke }} /><View style={{ height: 2, width: 19, borderRadius: 2, backgroundColor: stroke }} /></View>;
  if (name === 'new') return <View style={{ width: 21, height: 21, borderWidth: 1.6, borderColor: stroke, borderRadius: 7, alignItems: 'center', justifyContent: 'center' }}><View style={{ width: 11, height: 1.8, borderRadius: 2, backgroundColor: stroke }} /><View style={{ width: 1.8, height: 11, borderRadius: 2, backgroundColor: stroke, position: 'absolute' }} /></View>;
  if (name === 'todo') return <View style={{ width: 21, height: 20, justifyContent: 'space-around' }}>{[0, 1, 2].map(i => <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><View style={{ width: 4, height: 4, borderWidth: 1, borderColor: stroke }} /><View style={{ width: 12, height: 1.5, backgroundColor: stroke }} /></View>)}</View>;
  if (name === 'chat') return <View style={{ width: 20, height: 18, borderWidth: 1.6, borderColor: stroke, borderRadius: 5, justifyContent: 'center', paddingHorizontal: 4 }}><View style={{ height: 1.5, backgroundColor: stroke, marginBottom: 3 }} /><View style={{ width: 7, height: 1.5, backgroundColor: stroke }} /></View>;
  if (name === 'profile') return <View style={{ width: 22, height: 22, alignItems: 'center', justifyContent: 'flex-end' }}><View style={{ width: 8, height: 8, borderRadius: 4, borderWidth: 1.6, borderColor: stroke, marginBottom: 2 }} /><View style={{ width: 17, height: 8, borderWidth: 1.6, borderColor: stroke, borderTopLeftRadius: 9, borderTopRightRadius: 9, borderBottomWidth: 0 }} /></View>;
  if (name === 'stats') return (
    <View style={{ width: 22, height: 22, borderRadius: 11, overflow: 'hidden' }}>
      <View style={{ position: 'absolute', top: 0, left: 0, width: 11, height: 11, backgroundColor: '#F4A261' }} />
      <View style={{ position: 'absolute', top: 0, right: 0, width: 11, height: 11, backgroundColor: '#E9C46A' }} />
      <View style={{ position: 'absolute', bottom: 0, left: 0, width: 11, height: 11, backgroundColor: '#2A9D8F' }} />
      <View style={{ position: 'absolute', bottom: 0, right: 0, width: 11, height: 11, backgroundColor: '#6688CC' }} />
      <View style={{ position: 'absolute', left: 10, top: 0, width: 2, height: 22, backgroundColor: '#FFFFFF' }} />
      <View style={{ position: 'absolute', left: 0, top: 10, width: 22, height: 2, backgroundColor: '#FFFFFF' }} />
    </View>
  );
  return <View style={{ width: 22, height: 22, alignItems: 'center', justifyContent: 'center' }}><View style={{ position: 'absolute', top: 4, width: 13, height: 13, borderLeftWidth: 1.8, borderTopWidth: 1.8, borderColor: stroke, transform: [{ rotate: '45deg' }] }} /><View style={{ position: 'absolute', bottom: 1, width: 13, height: 11, borderLeftWidth: 1.8, borderRightWidth: 1.8, borderTopWidth: 1.8, borderColor: stroke }} /></View>;
}

export default function App() {
  return <SafeAreaProvider><AppContent /></SafeAreaProvider>;
}

function AppContent() {
  const insets = useSafeAreaInsets();
  const [token, setToken] = useState<string | null>(null);
  const [booting, setBooting] = useState(true);
  const [policyAccepted, setPolicyAccepted] = useState(false);
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [legalPage, setLegalPage] = useState<LegalPage | null>(null);
  const [consentPrompt, setConsentPrompt] = useState<'map' | 'realname' | null>(null);
  const [resumeConsentPrompt, setResumeConsentPrompt] = useState<'map' | 'realname' | null>(null);
  const [deletePromptVisible, setDeletePromptVisible] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [phone, setPhone] = useState(''); const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false); const [codeSending, setCodeSending] = useState(false); const [codeCooldown, setCodeCooldown] = useState(0); const [codeMessage, setCodeMessage] = useState(''); const [error, setError] = useState('');
  const { events, todos, account, setAccount, load, clear } = useUserData();
  const [emailDraft, setEmailDraft] = useState(''); const [emailCode, setEmailCode] = useState(''); const [emailHint, setEmailHint] = useState(''); const [emailBusy, setEmailBusy] = useState(false); const [emailCodeCooldown, setEmailCodeCooldown] = useState(0);
  const [emailEditing, setEmailEditing] = useState(false);
  const [nicknameDraft, setNicknameDraft] = useState(''); const [nicknameHint, setNicknameHint] = useState(''); const [nicknameBusy, setNicknameBusy] = useState(false);
  const [phoneDraft, setPhoneDraft] = useState(''); const [currentPhoneCode, setCurrentPhoneCode] = useState(''); const [newPhoneCode, setNewPhoneCode] = useState(''); const [phoneHint, setPhoneHint] = useState(''); const [phoneBusy, setPhoneBusy] = useState(false); const [currentPhoneCooldown, setCurrentPhoneCooldown] = useState(0); const [newPhoneCooldown, setNewPhoneCooldown] = useState(0);
  const [realNameModal, setRealNameModal] = useState(false); const [realName, setRealName] = useState(''); const [idNumber, setIdNumber] = useState(''); const [metaInfo, setMetaInfo] = useState<Record<string, unknown> | null>(null); const [realNameBusy, setRealNameBusy] = useState(false);
  const [realNameWebVisible, setRealNameWebVisible] = useState(false); const [certifyUrl, setCertifyUrl] = useState(''); const [realNameReturnUrl, setRealNameReturnUrl] = useState(''); const [certifyHint, setCertifyHint] = useState('完成认证后会自动查询结果。');
  const [selected, setSelected] = useState(new Date()); const [month, setMonth] = useState(new Date());
  const [tab, setTab] = useState<AppTab>('日历');
  const [profileSubpage, setProfileSubpage] = useState<ProfileSubpage | null>(null);
  const [routeHistory, setRouteHistory] = useState<AppRoute[]>([]);
  function navigateToRoute(route: AppRoute) {
    if (route.tab === tab && route.profileSubpage === profileSubpage) return;
    setRouteHistory(history => [...history, { tab, profileSubpage }]);
    setTab(route.tab);
    setProfileSubpage(route.profileSubpage);
  }
  function navigateTab(nextTab: AppTab) {
    navigateToRoute({ tab: nextTab, profileSubpage: null });
  }
  function navigateProfileSubpage(nextPage: ProfileSubpage) {
    if (nextPage === '昵称修改') {
      setNicknameDraft(account?.nickname || (account?.phone ? `${account.phone.slice(-4)}用户` : ''));
      setNicknameHint('');
    }
    if (nextPage === '手机号修改') {
      setPhoneDraft(''); setCurrentPhoneCode(''); setNewPhoneCode(''); setPhoneHint('');
    }
    if (nextPage === '邮箱绑定') {
      setEmailDraft(''); setEmailCode(''); setEmailHint(''); setEmailEditing(false);
    }
    navigateToRoute({ tab: '我的', profileSubpage: nextPage });
  }
  function goBack() {
    if (routeHistory.length) {
      const previous = routeHistory[routeHistory.length - 1];
      setRouteHistory(history => history.slice(0, -1));
      setTab(previous.tab);
      setProfileSubpage(previous.profileSubpage);
    } else if (tab !== '日历') {
      setTab('日历');
      setProfileSubpage(null);
    }
  }
  const [editor, setEditor] = useState(false); const [editing, setEditing] = useState<EventItem | null>(null);
  const [title, setTitle] = useState(''); const [startAt, setStartAt] = useState(localInput()); const [notes, setNotes] = useState('');
  const [pickerTarget, setPickerTarget] = useState<PickerTarget | null>(null); const [pickerValue, setPickerValue] = useState(new Date());
  const [place, setPlace] = useState<PickedPlace | null>(null); const [manualAddress, setManualAddress] = useState(''); const [mapVisible, setMapVisible] = useState(false);
  const [repeat, setRepeat] = useState(false); const [repeatEvery, setRepeatEvery] = useState('1'); const [repeatUnit, setRepeatUnit] = useState<Recurrence['unit']>('week');
  const [endType, setEndType] = useState<Recurrence['end_type']>('date'); const [endValue, setEndValue] = useState(() => dateKey(addDays(new Date(), 7))); const [reminder, setReminder] = useState('');
  const [newTodo, setNewTodo] = useState(''); const [searchQuery, setSearchQuery] = useState('');
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]); const [chatDraft, setChatDraft] = useState(''); const [chatSending, setChatSending] = useState(false); const [chatError, setChatError] = useState('');
  const [chatConversations, setChatConversations] = useState<ChatConversation[]>([]); const [activeConversationId, setActiveConversationId] = useState<number | null>(null); const [chatHistoryVisible, setChatHistoryVisible] = useState(false); const [chatHistoryLoading, setChatHistoryLoading] = useState(false);
  const chatScroll = useRef<React.ElementRef<typeof ScrollView>>(null);
  const chatHistoryDrawerWidth = Math.min(Dimensions.get('window').width * 0.82, 340);
  const chatHistoryTranslateX = useRef(new Animated.Value(-chatHistoryDrawerWidth)).current;
  const chatLastRequestAt = useRef(Date.now()); const chatTabVisited = useRef(false); const previousTab = useRef(tab);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (editor || realNameModal || realNameWebVisible || legalPage !== null || mapVisible || chatHistoryVisible || consentPrompt !== null || deletePromptVisible) return false;
      if (routeHistory.length || tab !== '日历' || profileSubpage !== null) {
        goBack();
        return true;
      }
      return false;
    });
    return () => subscription.remove();
  }, [editor, realNameModal, realNameWebVisible, legalPage, mapVisible, chatHistoryVisible, consentPrompt, deletePromptVisible, routeHistory, tab, profileSubpage]);

  useEffect(() => {
    Promise.all([
      AsyncStorage.getItem('chronoflow-token'),
      AsyncStorage.getItem(LEGAL_CONSENT_KEY),
      AsyncStorage.getItem(AGE_GROUP_KEY),
    ]).then(async ([savedToken, consentValue, ageValue]) => {
      let consent: { version?: string; ageGroup?: string } | null = null;
      try { consent = JSON.parse(consentValue || 'null'); } catch { consent = null; }
      const ageConfirmedBefore = ageValue === '18plus';
      const policyAcceptedBefore = consent?.version === LEGAL_POLICY_VERSION;
      setAgeConfirmed(ageConfirmedBefore);
      setPolicyAccepted(Boolean(policyAcceptedBefore));
      if (ageConfirmedBefore && policyAcceptedBefore && savedToken) {
        setToken(savedToken);
        try { await load(savedToken); }
        catch { await AsyncStorage.removeItem('chronoflow-token'); setToken(null); }
      } else if (!ageConfirmedBefore) {
        await AsyncStorage.multiRemove(['chronoflow-token', CHILD_PRIVACY_CONSENT_KEY, AGE_GROUP_KEY]);
      }
    }).finally(() => setBooting(false));
  }, [load]);
  useEffect(() => {
    if (profileSubpage !== '实名认证' || !token) return;
    let current = true;
    void api<AccountProfile>('/auth/me', token).then(profile => { if (current) setAccount(profile); }).catch(() => {});
    return () => { current = false; };
  }, [profileSubpage, token, setAccount]);
  useEffect(() => { if (token) void loadChatConversations(token); else { setChatConversations([]); setActiveConversationId(null); setChatMessages([]); } }, [token]);
  useEffect(() => { if (codeCooldown <= 0) return; const timer = setTimeout(() => setCodeCooldown(value => value - 1), 1000); return () => clearTimeout(timer); }, [codeCooldown]);
  useEffect(() => { if (emailCodeCooldown <= 0) return; const timer = setTimeout(() => setEmailCodeCooldown(value => value - 1), 1000); return () => clearTimeout(timer); }, [emailCodeCooldown]);
  useEffect(() => { if (currentPhoneCooldown <= 0) return; const timer = setTimeout(() => setCurrentPhoneCooldown(value => value - 1), 1000); return () => clearTimeout(timer); }, [currentPhoneCooldown]);
  useEffect(() => { if (newPhoneCooldown <= 0) return; const timer = setTimeout(() => setNewPhoneCooldown(value => value - 1), 1000); return () => clearTimeout(timer); }, [newPhoneCooldown]);

  function hasRequiredConsent() {
    return ageConfirmed && policyAccepted;
  }
  async function toggleAgeConfirmation() {
    const nextValue = !ageConfirmed;
    setAgeConfirmed(nextValue);
    if (nextValue) await AsyncStorage.setItem(AGE_GROUP_KEY, '18plus');
    else {
      await AsyncStorage.multiRemove(['chronoflow-token', AGE_GROUP_KEY, AMAP_CONSENT_KEY]);
      setToken(null);
      clear();
    }
  }
  async function clearLocalSession() {
    await AsyncStorage.multiRemove(['chronoflow-token', 'chronoflow-chat-last-request-at', LEGAL_CONSENT_KEY, CHILD_PRIVACY_CONSENT_KEY, AGE_GROUP_KEY, AMAP_CONSENT_KEY]);
    setPhone('');
    setCode('');
    setError('');
    setCodeMessage('');
    setCodeCooldown(0);
    setPolicyAccepted(false);
    setAgeConfirmed(false);
    clear();
    setToken(null);
    setTab('日历');
    setProfileSubpage(null);
    setRouteHistory([]);
  }
  async function withdrawPrivacyConsent() {
    await clearLocalSession();
  }
  async function requestCode() {
    if (!phone.trim()) { setError('请先输入手机号'); return; }
    if (codeCooldown > 0 || codeSending) return;
    setCodeSending(true); setError(''); setCodeMessage('');
    try {
      const result = await api<{ development_code?: string; message: string }>('/auth/request-code', undefined, { method: 'POST', body: JSON.stringify({ phone: phone.trim() }) });
      setCodeMessage(result.development_code ? '验证码已准备好' : '验证码已发送，请查收短信'); setCodeCooldown(60);
    } catch (e) { setError(e instanceof Error ? e.message : '验证码发送失败'); }
    finally { setCodeSending(false); }
  }
  async function signIn() {
    if (!hasRequiredConsent()) { Alert.alert('请先完成授权', '请确认已年满18周岁，并阅读、同意用户协议和隐私政策。'); return; }
    setBusy(true); setError('');
    try { const result = await api<{ access_token: string }>('/auth/verify', undefined, { method: 'POST', body: JSON.stringify({ phone, code, age_confirmed: ageConfirmed, legal_policy_version: LEGAL_POLICY_VERSION }) }); await AsyncStorage.setItem('chronoflow-token', result.access_token); setToken(result.access_token); await load(result.access_token); }
    catch (e) { setError(e instanceof Error ? e.message : '登录失败'); } finally { setBusy(false); }
  }
  async function togglePolicyAcceptance() {
    if (policyAccepted) {
      setPolicyAccepted(false);
      await AsyncStorage.removeItem(LEGAL_CONSENT_KEY);
      await AsyncStorage.removeItem('chronoflow-token');
      await AsyncStorage.removeItem(AMAP_CONSENT_KEY);
      setAccount(null); setToken(null);
      return;
    }
    setPolicyAccepted(true);
    await AsyncStorage.setItem(LEGAL_CONSENT_KEY, JSON.stringify({ version: LEGAL_POLICY_VERSION, ageGroup: '18plus', acceptedAt: new Date().toISOString() }));
    const savedToken = await AsyncStorage.getItem('chronoflow-token');
    if (savedToken) { setToken(savedToken); try { await load(savedToken); } catch { await AsyncStorage.removeItem('chronoflow-token'); setToken(null); } }
  }
  function openDateTimePicker(target: PickerTarget) {
    const value = target === 'startDate' || target === 'startTime'
      ? new Date(startAt)
      : dateFromKey(endValue) || addDays(new Date(startAt), 7);
    setPickerTarget(target); setPickerValue(value);
  }
  function applyPickerValue(value: Date) {
    if (pickerTarget === 'startDate' || pickerTarget === 'startTime') {
      setStartAt(localInput(value));
      if (endType === 'date' && endValue < dateKey(value)) setEndValue(dateKey(addDays(value, 7)));
    } else if (pickerTarget === 'recurrenceEnd') {
      setEndValue(dateKey(value));
    }
  }
  function chooseRecurrenceEndType(type: 'date' | 'count') {
    setEndType(type);
    setEndValue(type === 'date' ? dateKey(addDays(new Date(startAt), 7)) : '10');
  }
  async function saveEvent() {
    if (!title.trim() || !token) return;
    if (!place) { Alert.alert('请选择地图位置', '保存日程前，请先在地图上搜索或选择一个位置。'); return; }
    const recurrence: Recurrence | null = repeat ? { interval: Math.max(1, Number(repeatEvery) || 1), unit: repeatUnit, end_type: endType === 'date' ? 'date' : 'count', end_value: endType === 'date' ? endValue : Math.max(1, Number(endValue) || 1) } : null;
    const body = { title: title.trim(), start_at: new Date(startAt).toISOString(), notes: notes.trim() || null, place_name: place.name, address: manualAddress.trim() || null, latitude: place.latitude, longitude: place.longitude, recurrence, reminder_minutes: reminder === '' ? null : Math.max(0, Number(reminder) || 0) };
    try { if (editing) await api(`/events/${editing.id}`, token, { method: 'PUT', body: JSON.stringify(body) }); else await api('/events', token, { method: 'POST', body: JSON.stringify(body) }); await load(token); setEditor(false); }
    catch (e) { Alert.alert('保存失败', e instanceof Error ? e.message : '请稍后重试'); }
  }
  function openEditor(item?: EventItem) {
    const entryTime = new Date();
    const selectedDateTime = new Date(selected);
    selectedDateTime.setHours(entryTime.getHours(), entryTime.getMinutes(), 0, 0);
    const initialStartAt = item ? localInput(new Date(item.start_at)) : localInput(selectedDateTime);
    setEditing(item || null); setTitle(item?.title || ''); setStartAt(initialStartAt); setNotes(item?.notes || '');
    setPlace(item?.latitude != null && item.longitude != null ? { name: item.place_name || '地图所选位置', latitude: item.latitude, longitude: item.longitude } : null);
    const recurrence = item?.recurrence;
    setManualAddress(item?.address || ''); setRepeat(Boolean(recurrence)); setRepeatEvery(String(recurrence?.interval || 1)); setRepeatUnit(recurrence?.unit || 'week');
    setEndType(recurrence?.end_type === 'count' ? 'count' : 'date');
    setEndValue(recurrence?.end_type === 'date' ? String(recurrence.end_value) : recurrence?.end_type === 'count' ? String(recurrence.end_value || 10) : dateKey(addDays(new Date(initialStartAt), 7)));
    setReminder(item?.reminder_minutes == null ? '' : String(item.reminder_minutes)); setEditor(true);
  }
  async function addTodo() { if (!token || !newTodo.trim()) return; try { await api('/todos', token, { method: 'POST', body: JSON.stringify({ title: newTodo.trim() }) }); setNewTodo(''); await load(token); } catch (e) { Alert.alert('添加失败', e instanceof Error ? e.message : '请稍后重试'); } }
  async function toggleTodo(todo: TodoItem) { if (!token) return; try { await api(`/todos/${todo.id}`, token, { method: 'PATCH', body: JSON.stringify({ completed: !todo.completed }) }); await load(token); } catch (e) { Alert.alert('更新失败', e instanceof Error ? e.message : '请稍后重试'); } }
  function deleteTodo(todo: TodoItem) {
    if (!token) return;
    Alert.alert('删除待办', `确定删除“${todo.title}”吗？`, [
      { text: '取消', style: 'cancel' },
      { text: '删除', style: 'destructive', onPress: () => { void (async () => { try { await api(`/todos/${todo.id}`, token, { method: 'DELETE' }); await load(token); } catch (e) { Alert.alert('删除失败', e instanceof Error ? e.message : '请稍后重试'); } })(); } },
    ]);
  }
  function openChatHistory() {
    setChatHistoryVisible(true);
    void loadChatConversations(token, false);
    Animated.spring(chatHistoryTranslateX, { toValue: 0, damping: 26, stiffness: 250, useNativeDriver: true }).start();
  }
  function closeChatHistory() {
    Animated.timing(chatHistoryTranslateX, { toValue: -chatHistoryDrawerWidth, duration: 180, useNativeDriver: true }).start(({ finished }) => {
      if (finished) setChatHistoryVisible(false);
    });
  }
  async function loadChatConversations(authToken = token, selectLatest = true) {
    if (!authToken) return;
    try {
      const conversations = await api<ChatConversation[]>('/ai/conversations', authToken);
      setChatConversations(conversations);
      if (selectLatest && activeConversationId == null && conversations.length) await selectChatConversation(conversations[0].id, authToken);
    } catch (e) { setChatError(e instanceof Error ? e.message : '会话加载失败'); }
  }
  async function selectChatConversation(conversationId: number, authToken = token) {
    if (!authToken) return;
    setChatHistoryLoading(true); setChatError('');
    try {
      const [messages, audits] = await Promise.all([
        api<ChatMessageItem[]>(`/ai/conversations/${conversationId}/messages`, authToken),
        api<ChatToolCallAudit[]>(`/ai/conversations/${conversationId}/tool-call-audits`, authToken),
      ]);
      const auditById = new Map(audits.map(audit => [audit.id, audit]));
      setActiveConversationId(conversationId);
      setChatMessages(messages.map(item => ({ id: String(item.id), role: item.role, content: item.content, toolCalls: (item.metadata?.toolCallIds || []).flatMap(id => { const audit = auditById.get(id); return audit ? [{ id, name: audit.tool_name, status: audit.status, input: audit.arguments, output: audit.result_summary || audit.error_message || undefined }] : []; }) })));
      closeChatHistory();
    } catch (e) { setChatError(e instanceof Error ? e.message : '消息加载失败'); }
    finally { setChatHistoryLoading(false); }
  }
  async function startNewChat() {
    if (!token || chatSending) return;
    setChatError('');
    chatLastRequestAt.current = Date.now(); void AsyncStorage.setItem('chronoflow-chat-last-request-at', String(chatLastRequestAt.current)).catch(() => {});
    setActiveConversationId(null); setChatMessages([]); closeChatHistory();
  }
  function deleteChatConversation(item: ChatConversation) {
    if (!token) return;
    Alert.alert('删除会话', `确定删除“${item.title}”及其中的消息吗？`, [
      { text: '取消', style: 'cancel' },
      { text: '删除', style: 'destructive', onPress: async () => {
        try {
          await api(`/ai/conversations/${item.id}`, token, { method: 'DELETE' });
          setChatConversations(current => current.filter(conversation => conversation.id !== item.id));
          if (activeConversationId === item.id) { setActiveConversationId(null); setChatMessages([]); }
        } catch (e) { Alert.alert('删除失败', e instanceof Error ? e.message : '请稍后重试'); }
      } },
    ]);
  }
  async function sendChat() {
    const message = chatDraft.trim();
    if (!token || !message || chatSending) return;
    const assistantId = `${Date.now()}-assistant`;
    let receivedTokens = false;
    let cancelStream: (() => Promise<void>) | null = null;
    setChatDraft(''); setChatError(''); setChatSending(true);
    chatLastRequestAt.current = Date.now();
    void AsyncStorage.setItem('chronoflow-chat-last-request-at', String(chatLastRequestAt.current)).catch(() => {});
    let conversationId = activeConversationId;
    try {
      if (conversationId == null) {
        const created = await api<ChatConversation>('/ai/conversations', token, { method: 'POST' });
        conversationId = created.id; setActiveConversationId(created.id);
      }
    } catch (e) { setChatSending(false); setChatDraft(message); setChatError(e instanceof Error ? e.message : '无法创建会话'); return; }
    setChatMessages(current => [...current, { id: `${Date.now()}-user`, role: 'user', content: message }, { id: assistantId, role: 'assistant', content: '', streaming: true }]);
    try {
      const response = await expoFetch(`${API_URL}/ai/chat/stream`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, Accept: 'text/event-stream' },
        body: JSON.stringify({ message, conversation_id: conversationId }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.detail || '纪灵暂时无法回复，请稍后再试');
      }
      if (!response.body) throw new Error('当前设备不支持流式接收');
      const reader = response.body.getReader();
      cancelStream = () => reader.cancel();
      const decoder = new TextDecoder();
      let buffer = '';
      let streamFinished = false;
      const handleFrame = (frame: string) => {
        const lines = frame.split('\n');
        const event = lines.find(line => line.startsWith('event:'))?.slice(6).trim() || 'message';
        const data = lines.filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n');
        if (!data) return;
        const payload = JSON.parse(data) as { delta?: string; error?: { message?: string }; toolCall?: ChatToolCall };
        if (event === 'content.delta' && payload.delta) {
          receivedTokens = true;
          setChatMessages(current => current.map(item => item.id === assistantId ? { ...item, content: item.content + payload.delta } : item));
        } else if (event === 'tool.call' && payload.toolCall) {
          setChatMessages(current => current.map(item => item.id === assistantId ? { ...item, toolCalls: [...(item.toolCalls || []).filter(call => call.id !== payload.toolCall!.id), payload.toolCall!] } : item));
        } else if (event === 'error') {
          throw new Error(payload.error?.message || '纪灵暂时无法回复，请稍后再试');
        } else if (event === 'complete') {
          streamFinished = true;
        }
      };
      while (true) {
        const { done, value } = await reader.read();
        buffer += decoder.decode(value, { stream: !done });
        buffer = buffer.replace(/\r\n/g, '\n');
        let boundary = buffer.indexOf('\n\n');
        while (boundary >= 0) {
          handleFrame(buffer.slice(0, boundary));
          buffer = buffer.slice(boundary + 2);
          boundary = buffer.indexOf('\n\n');
        }
        if (done) break;
      }
      if (buffer.trim()) handleFrame(buffer);
      reader.releaseLock();
      cancelStream = null;
      if (!streamFinished) throw new Error('连接中断，已保留已收到的内容');
      setChatMessages(current => current.map(item => item.id === assistantId ? { ...item, streaming: false } : item));
      await loadChatConversations(token, false);
      if (conversationId != null) await selectChatConversation(conversationId, token);
    } catch (e) {
      await cancelStream?.().catch(() => {});
      setChatError(e instanceof Error ? e.message : '发送失败，请稍后重试');
      setChatDraft(message);
      setChatMessages(current => receivedTokens
        ? current.map(item => item.id === assistantId ? { ...item, streaming: false } : item)
        : current.filter(item => item.id !== assistantId));
    } finally { setChatSending(false); }
  }

  useEffect(() => {
    const wasInChat = previousTab.current === '纪灵';
    if (tab === '纪灵' && !wasInChat) {
      const previouslyVisited = chatTabVisited.current;
      chatTabVisited.current = true;
      void AsyncStorage.getItem('chronoflow-chat-last-request-at').then(value => {
        const lastRequestAt = value ? Number(value) : chatLastRequestAt.current;
        if (previousTab.current === '纪灵' && (previouslyVisited || value) && Date.now() - lastRequestAt >= 10 * 60 * 1000) void startNewChat();
      });
    }
    previousTab.current = tab;
  }, [tab, token]);

  useEffect(() => {
    let previousState = AppState.currentState;
    const subscription = AppState.addEventListener('change', nextState => {
      if (previousState?.match(/inactive|background/) && nextState === 'active' && tab === '纪灵' && Date.now() - chatLastRequestAt.current >= 10 * 60 * 1000) void startNewChat();
      previousState = nextState;
    });
    return () => subscription.remove();
  }, [tab, token]);

  const currentItems = useMemo(() => getOccurrences(events, selected), [events, selected]);
  const days = useMemo(() => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1); const offset = (first.getDay() + 6) % 7;
    return Array.from({ length: 42 }, (_, i) => new Date(month.getFullYear(), month.getMonth(), 1 - offset + i));
  }, [month]);
  const searchText = searchQuery.trim().toLocaleLowerCase();
  const activeChatConversation = chatConversations.find(item => item.id === activeConversationId);
  const contextUsagePercent = Math.max(0, Math.min(100, Math.round(activeChatConversation?.context_usage_percent ?? 0)));
  const lastAssistantMessageId = [...chatMessages].reverse().find(message => message.role === 'assistant')?.id;
  const startDate = new Date(startAt);
  const startDateLabel = startDate.toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' });
  const startTimeLabel = startDate.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
  const recurrenceEndDateLabel = dateFromKey(endValue)?.toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' }) || '请选择日期';
  const recurrenceEndMinimum = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate());
  const nicknameAvailableAt = account?.nickname_change_available_at ? new Date(account.nickname_change_available_at) : null;
  const nicknameCoolingDown = Boolean(nicknameAvailableAt && nicknameAvailableAt.getTime() > Date.now());
  const eventSearchResults = useMemo(() => searchText ? events.filter(event => [event.title, event.notes, event.place_name, event.address].some(value => value?.toLocaleLowerCase().includes(searchText))).sort((a, b) => b.start_at.localeCompare(a.start_at)) : [], [events, searchText]);
  const todoSearchResults = useMemo(() => searchText ? todos.filter(todo => todo.title.toLocaleLowerCase().includes(searchText)) : [], [todos, searchText]);


  async function requestEmailBindingCode() {
    if (!token || emailCodeCooldown > 0 || emailBusy) return;
    setEmailBusy(true); setEmailHint('');
    try {
      const result = await api<{ message: string; development_code?: string }>('/auth/email/request-code', token, { method: 'POST', body: JSON.stringify({ email: emailDraft.trim() }) });
      setEmailHint(result.development_code ? `开发验证码：${result.development_code}` : result.message);
      setEmailCodeCooldown(60);
    } catch (err) { setEmailHint(err instanceof Error ? err.message : '验证码发送失败'); }
    finally { setEmailBusy(false); }
  }

  async function bindEmail() {
    if (!token) return;
    setEmailBusy(true); setEmailHint('');
    try {
      await api('/auth/email/verify', token, { method: 'POST', body: JSON.stringify({ email: emailDraft.trim(), code: emailCode.trim() }) });
      setAccount(await api<AccountProfile>('/auth/me', token)); setEmailDraft(''); setEmailCode(''); setEmailHint('邮箱更新成功'); setEmailEditing(false);
    } catch (err) { setEmailHint(err instanceof Error ? err.message : '邮箱绑定失败'); }
    finally { setEmailBusy(false); }
  }

  async function updateNickname() {
    if (!token || nicknameBusy) return;
    setNicknameBusy(true); setNicknameHint('');
    try {
      await api('/auth/profile/nickname', token, { method: 'PATCH', body: JSON.stringify({ nickname: nicknameDraft.trim() }) });
      setAccount(await api<AccountProfile>('/auth/me', token));
      setNicknameHint('昵称已更新');
    } catch (err) { setNicknameHint(err instanceof Error ? err.message : '昵称更新失败'); }
    finally { setNicknameBusy(false); }
  }

  async function requestPhoneChangeCode(target: 'current' | 'new') {
    if (!token || phoneBusy) return;
    const phoneNumber = target === 'current' ? account?.phone || '' : phoneDraft.trim();
    if (!phoneNumber) { setPhoneHint('请先输入新手机号'); return; }
    setPhoneBusy(true); setPhoneHint('');
    try {
      const result = await api<{ message: string; development_code?: string }>('/auth/phone-change/request-code', token, { method: 'POST', body: JSON.stringify({ phone: phoneNumber, target }) });
      setPhoneHint(result.development_code ? `开发验证码：${result.development_code}` : result.message);
      if (target === 'current') setCurrentPhoneCooldown(60); else setNewPhoneCooldown(60);
    } catch (err) { setPhoneHint(err instanceof Error ? err.message : '验证码发送失败'); }
    finally { setPhoneBusy(false); }
  }

  async function changePhone() {
    if (!token || phoneBusy) return;
    setPhoneBusy(true); setPhoneHint('');
    try {
      await api('/auth/phone-change/verify', token, { method: 'POST', body: JSON.stringify({ phone: phoneDraft.trim(), current_code: currentPhoneCode.trim(), new_code: newPhoneCode.trim() }) });
      setAccount(await api<AccountProfile>('/auth/me', token));
      setPhoneHint('手机号已更新'); setPhoneDraft(''); setCurrentPhoneCode(''); setNewPhoneCode('');
    } catch (err) { setPhoneHint(err instanceof Error ? err.message : '手机号更新失败'); }
    finally { setPhoneBusy(false); }
  }

  async function startRealNameVerification() {
    if (!token || !metaInfo) return;
    setRealNameBusy(true);
    try {
      const result = await api<{ certify_url: string; return_url?: string }>('/auth/realname', token, { method: 'POST', body: JSON.stringify({ realName, idNumber, metaInfo }) });
      setCertifyUrl(result.certify_url); setRealNameReturnUrl(result.return_url || ''); setCertifyHint('完成认证后会自动查询结果。');
      setRealName(''); setIdNumber(''); setMetaInfo(null);
      setRealNameModal(false);
      setRealNameWebVisible(true);
    } catch (err) { Alert.alert('无法发起认证', err instanceof Error ? err.message : '请稍后重试'); }
    finally { setRealNameBusy(false); }
  }

  function confirmRealNameProcessing() {
    setConsentPrompt('realname');
  }

  async function openMapPicker() {
    const accepted = await AsyncStorage.getItem(AMAP_CONSENT_KEY);
    if (accepted === '1') { setMapVisible(true); return; }
    setConsentPrompt('map');
  }

  function requestAccountDeletion() {
    setDeletePromptVisible(true);
  }

  function openPrivacyFromPrompt() {
    if (consentPrompt) setResumeConsentPrompt(consentPrompt);
    setConsentPrompt(null);
    setLegalPage('privacy');
  }

  function closeLegalPage() {
    setLegalPage(null);
    if (resumeConsentPrompt) {
      setConsentPrompt(resumeConsentPrompt);
      setResumeConsentPrompt(null);
    }
  }

  async function confirmAccountDeletion() {
    if (!token || deleteBusy) return;
    setDeleteBusy(true);
    try {
      await api('/auth/account', token, { method: 'DELETE' });
      await clearLocalSession();
      setDeletePromptVisible(false);
      Alert.alert('账号已注销', '账号及关联数据已删除。');
    } catch (err) { Alert.alert('注销失败', err instanceof Error ? err.message : '请稍后重试'); }
    finally { setDeleteBusy(false); }
  }

  async function refreshRealNameStatus(showMessage = true) {
    if (!token) return;
    setRealNameBusy(true);
    try {
      const result = await api<{ status: AccountProfile['real_name_status']; verified: boolean; message: string }>('/auth/realname/result', token);
      setAccount(await api<AccountProfile>('/auth/me', token));
      setCertifyHint(result.message);
      if (result.verified) { setRealNameWebVisible(false); setCertifyUrl(''); }
      if (showMessage) Alert.alert('实名认证', result.message);
    } catch (err) { if (showMessage) Alert.alert('查询失败', err instanceof Error ? err.message : '请稍后重试'); }
    finally { setRealNameBusy(false); }
  }

  if (booting) return <SafeAreaView style={styles.center}><ActivityIndicator color={green} /></SafeAreaView>;
  if (!token) return <SafeAreaView style={styles.login}><StatusBar style="dark" /><View style={styles.brand}><Text style={styles.loginTitle}>时纪流</Text><Text style={styles.loginSub}>把时间，留给重要的事。</Text></View>
    <View style={styles.loginCard}>
      <Text style={styles.fieldLabel}>手机号</Text><TextInput value={phone} onChangeText={value => { setPhone(value); setError(''); setCodeMessage(''); }} placeholder="请输入手机号" keyboardType="phone-pad" style={styles.input} />
      <Text style={[styles.fieldLabel, { marginTop: 16 }]}>短信验证码</Text><View style={styles.codeRow}><TextInput value={code} onChangeText={setCode} placeholder="输入验证码" keyboardType="number-pad" style={[styles.input, { flex: 1 }]} /><Pressable disabled={codeSending || codeCooldown > 0} style={[styles.codeButton, (codeSending || codeCooldown > 0) && styles.codeButtonDisabled]} onPress={requestCode}><Text style={styles.codeButtonText}>{codeSending ? '发送中…' : codeCooldown > 0 ? `${codeCooldown} 秒后重试` : '获取验证码'}</Text></Pressable></View>
      {!!codeMessage && <Text style={styles.successHint}>{codeMessage}</Text>}{!!error && <Text style={styles.error}>{error}</Text>}
      <View style={styles.ageConsentRow}>
        <Pressable onPress={() => void toggleAgeConfirmation()} accessibilityRole="checkbox" accessibilityState={{ checked: ageConfirmed }} hitSlop={6} style={styles.legalCheckboxTouch}>
          <View style={[styles.legalCheckbox, ageConfirmed && styles.legalCheckboxChecked]}>{ageConfirmed && <Text style={styles.legalCheckboxTick}>✓</Text>}</View>
        </Pressable>
        <Text style={styles.legalConsentText}>我确认已年满18周岁</Text>
      </View>
      <View style={styles.legalConsentRow}>
        <Pressable onPress={() => void togglePolicyAcceptance()} accessibilityRole="checkbox" accessibilityState={{ checked: policyAccepted }} hitSlop={6} style={styles.legalCheckboxTouch}>
          <View style={[styles.legalCheckbox, policyAccepted && styles.legalCheckboxChecked]}>{policyAccepted && <Text style={styles.legalCheckboxTick}>✓</Text>}</View>
        </Pressable>
        <View style={styles.legalConsentCopy}>
          <Text style={styles.legalConsentText}>我已阅读并同意</Text>
          <Pressable onPress={() => setLegalPage('terms')} hitSlop={8} accessibilityRole="link"><Text style={styles.legalLink}>《用户协议》</Text></Pressable>
          <Text style={styles.legalConsentText}>和</Text>
          <Pressable onPress={() => setLegalPage('privacy')} hitSlop={8} accessibilityRole="link"><Text style={styles.legalLink}>《隐私政策》</Text></Pressable>
        </View>
      </View>
      <Pressable style={[styles.primary, { marginTop: 12 }, busy && styles.profileActionDisabled]} onPress={signIn} disabled={busy}><Text style={styles.primaryText}>{busy ? '登录中…' : '登录 / 注册'}</Text></Pressable>
    </View>
      <Modal visible={legalPage !== null} animationType="slide" statusBarTranslucent={Platform.OS === 'android'} onRequestClose={closeLegalPage}>
        <SafeAreaView style={[styles.legalWebSafe, { paddingTop: Platform.OS === 'android' ? NativeStatusBar.currentHeight ?? 24 : 0 }]}>
          <View style={styles.legalWebHeader}><Pressable onPress={closeLegalPage} hitSlop={10} style={styles.legalWebBack}><Text style={styles.legalWebBackText}>‹</Text></Pressable><Text style={styles.legalWebTitle}>{legalPage ? LEGAL_PAGE_TITLES[legalPage] : ''}</Text><View style={styles.legalWebBack} /></View>
          {legalPage && <WebView key={legalPage} source={{ uri: LEGAL_PAGE_URLS[legalPage] }} originWhitelist={['https://*']} style={styles.legalWebView} />}
        </SafeAreaView>
      </Modal>
    </SafeAreaView>;

  return <SafeAreaView style={[styles.safe, Platform.OS === 'android' && { paddingBottom: insets.bottom }]}><StatusBar style="dark" />{tab !== '我的' && <View style={styles.appHeader}>
    {tab === '日历' && <View style={styles.topbarSearchRow}><View style={[styles.searchBox, styles.topbarSearchBox]}><Text style={styles.searchIcon}>⌕</Text><TextInput value={searchQuery} onChangeText={setSearchQuery} placeholder="搜索日程和待办" returnKeyType="search" style={styles.searchInput}/>{!!searchQuery && <Pressable onPress={() => setSearchQuery('')} hitSlop={8}><Text style={styles.searchClear}>×</Text></Pressable>}</View><Pressable onPress={() => navigateTab('统计')} style={styles.topbarIconButton} accessibilityLabel="数据统计"><ToolbarGlyph name="stats" color="#666666" /></Pressable></View>}
    {tab === '待办' && <View style={[styles.todoAdd, styles.todoTopbar]}><TextInput value={newTodo} onChangeText={setNewTodo} placeholder="添加一件待办…" style={styles.todoInput} onSubmitEditing={addTodo} returnKeyType="done"/><Pressable onPress={addTodo} style={styles.todoAddButton}><Text style={styles.todoAddText}>＋</Text></Pressable></View>}
    {tab === '纪灵' && <View style={styles.chatTop}><Pressable onPress={openChatHistory} disabled={chatSending} style={styles.topbarIconButton} accessibilityLabel="历史会话"><ToolbarGlyph name="history" /></Pressable><View style={styles.chatHeaderTitle}><Text style={styles.chatHeaderName}>纪灵</Text></View><Pressable onPress={startNewChat} disabled={chatSending} style={styles.topbarIconButton} accessibilityLabel="新建会话"><ToolbarGlyph name="new" /></Pressable></View>}
    {tab === '统计' && <Pressable onPress={goBack} style={styles.statsBackButton}><Text style={styles.topbarIcon}>‹</Text></Pressable>}
  </View>}
    {tab === '日历' ? <ScrollView contentContainerStyle={styles.content}>
      {searchText ? <View>
        <View style={styles.searchSectionHeading}><Text style={styles.searchSectionTitle}>日程</Text><Text style={styles.searchCount}>{eventSearchResults.length} 条</Text></View>
        {eventSearchResults.map(item => <Pressable key={`event-${item.id}`} onPress={() => { const eventDate = new Date(item.start_at); setSelected(eventDate); setMonth(new Date(eventDate.getFullYear(), eventDate.getMonth(), 1)); openEditor(item); }} style={styles.eventCard}><View style={styles.eventRail}/><View style={styles.eventBody}><Text style={styles.searchMeta}>{new Date(item.start_at).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })} · {item.recurrence ? '重复日程' : '单次日程'}</Text><Text style={styles.eventTitle}>{item.title}</Text>{item.place_name ? <Text style={styles.eventPlace}>⌖ 地图位置：{item.place_name}</Text> : null}{item.address ? <Text style={styles.eventPlace}>详细地址：{item.address}</Text> : null}</View></Pressable>)}
        <View style={styles.searchSectionHeading}><Text style={styles.searchSectionTitle}>待办</Text><Text style={styles.searchCount}>{todoSearchResults.length} 条</Text></View>
        {todoSearchResults.map(todo => <View key={`todo-${todo.id}`} style={styles.todoRow}><View style={[styles.checkbox, todo.completed && styles.checked]}>{todo.completed && <Text style={styles.checkMark}>✓</Text>}</View><Text style={[styles.todoTitle, todo.completed && styles.todoDone]}>{todo.title}</Text><Text style={styles.searchTodoStatus}>{todo.completed ? '已完成' : '未完成'}</Text></View>)}
        {eventSearchResults.length === 0 && todoSearchResults.length === 0 && <View style={styles.empty}><Text style={styles.emptyTitle}>没有找到相关内容</Text><Text style={styles.emptySub}>试试其他日程或待办关键词。</Text></View>}
      </View> : <>
      <View style={styles.monthRow}><Pressable onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} style={styles.arrow}><Text style={styles.arrowText}>‹</Text></Pressable><Pressable onPress={() => { setMonth(new Date()); setSelected(new Date()); }}><Text style={styles.monthTitle}>{month.getFullYear()}年 {month.getMonth() + 1}月</Text></Pressable><Pressable onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} style={styles.arrow}><Text style={styles.arrowText}>›</Text></Pressable></View>
      <View style={styles.weekdayRow}>{['一', '二', '三', '四', '五', '六', '日'].map(d => <Text key={d} style={styles.weekday}>{d}</Text>)}</View>
      <View style={styles.calendarGrid}>{days.map((day, idx) => { const inMonth = day.getMonth() === month.getMonth(); const active = dateKey(day) === dateKey(selected); const has = getOccurrences(events, day).length > 0; return <Pressable key={`${dateKey(day)}-${idx}`} onPress={() => { setSelected(day); setMonth(new Date(day.getFullYear(), day.getMonth(), 1)); }} style={styles.dayCell}><View style={[styles.dayNumber, active && styles.dayNumberActive]}><Text style={[styles.dayText, !inMonth && styles.dayTextMuted, active && styles.dayTextActive]}>{day.getDate()}</Text></View>{has && <View style={[styles.dot, active && styles.dotActive]} />}</Pressable>; })}</View>
      <View style={styles.sectionHeading}><View><Text style={styles.sectionTitle}>{selected.getMonth() + 1}月{selected.getDate()}日</Text><Text style={styles.sectionSub}>{['周日', '周一', '周二', '周三', '周四', '周五', '周六'][selected.getDay()]}</Text></View><View style={styles.sectionActions}><Pressable onPress={() => { const today = new Date(); setSelected(today); setMonth(new Date(today.getFullYear(), today.getMonth(), 1)); }} style={styles.todayButton}><Text style={styles.todayButtonText}>今天</Text></Pressable><Pressable onPress={() => openEditor()} style={styles.addButton}><Text style={styles.addButtonText}>＋ 新建</Text></Pressable></View></View>
      {currentItems.length === 0 ? <View style={styles.empty}><Text style={styles.emptyTitle}>这一天还没有安排</Text><Text style={styles.emptySub}>点击新建添加日程</Text></View> : currentItems.map(item => <Pressable key={item.id} onPress={() => openEditor(item)} style={styles.eventCard}><View style={styles.eventRail} /><View style={styles.eventBody}><View style={styles.eventTop}><Text style={styles.eventTime}>{new Date(item.start_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text><Text style={styles.eventTag}>{item.recurrence ? '重复日程' : '日程'}</Text></View><Text style={styles.eventTitle}>{item.title}</Text>{item.place_name ? <Text style={styles.eventPlace}>⌖ 地图位置：{item.place_name}</Text> : null}{item.address ? <Text style={styles.eventPlace}>详细地址：{item.address}</Text> : null}{item.recurrence ? <Text style={styles.eventPlace}>↻  每{item.recurrence.interval}{({ day: '天', week: '周', month: '月', year: '年' } as const)[item.recurrence.unit]}</Text> : null}</View></Pressable>)}
      </>}
    </ScrollView> : tab === '统计' ? <StatisticsScreen events={events} todos={todos} /> : tab === '待办' ? <ScrollView contentContainerStyle={[styles.content, styles.todoContent]}>
      {todos.filter(t => !t.completed).length === 0 ? (todos.length === 0 ? <View style={styles.todoEmpty}><Text style={styles.todoEmptyTitle}>还没有待办</Text><Text style={styles.todoEmptyHint}>在上方写下要做的事</Text></View> : null) : <><View style={styles.listHeading}><Text style={styles.listTitle}>进行中</Text><Text style={styles.listCount}>{todos.filter(t => !t.completed).length}</Text></View>{todos.filter(t => !t.completed).map(todo => <View key={todo.id} style={styles.todoRow}><Pressable onPress={() => toggleTodo(todo)} style={styles.checkbox} hitSlop={10} accessibilityRole="checkbox" accessibilityState={{ checked: false }} accessibilityLabel={`完成待办：${todo.title}`} /><Text style={styles.todoTitle}>{todo.title}</Text><Pressable onPress={() => deleteTodo(todo)} hitSlop={10} accessibilityRole="button" accessibilityLabel={`删除待办：${todo.title}`}><Text style={styles.trash}>×</Text></Pressable></View>)}</>}
      {todos.some(t => t.completed) && <><View style={[styles.listHeading, { marginTop: todos.some(t => !t.completed) ? 26 : 0 }]}><Text style={styles.listTitle}>已完成</Text><Text style={styles.listCount}>{todos.filter(t => t.completed).length}</Text></View>{todos.filter(t => t.completed).map(todo => <View key={todo.id} style={styles.todoRow}><Pressable onPress={() => toggleTodo(todo)} style={[styles.checkbox, styles.checked]} hitSlop={10} accessibilityRole="checkbox" accessibilityState={{ checked: true }} accessibilityLabel={`恢复待办：${todo.title}`}><Text style={styles.checkMark}>✓</Text></Pressable><Text style={[styles.todoTitle, styles.todoDone]}>{todo.title}</Text><Pressable onPress={() => deleteTodo(todo)} hitSlop={10} accessibilityRole="button" accessibilityLabel={`删除待办：${todo.title}`}><Text style={styles.trash}>×</Text></Pressable></View>)}</>}
    </ScrollView> : tab === '纪灵' ? <KeyboardAvoidingView style={styles.chatScreen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView ref={chatScroll} style={styles.chatHistory} contentContainerStyle={[styles.chatHistoryContent, chatMessages.length === 0 && styles.chatWelcomeCentered]} keyboardShouldPersistTaps="handled" onContentSizeChange={() => chatScroll.current?.scrollToEnd({ animated: true })}>
        {chatMessages.length === 0 && <View style={styles.chatWelcome}><Text style={styles.chatWelcomeEyebrow}>时纪流 · 纪灵</Text><Text style={styles.chatWelcomeTitle}>今天想先处理什么？</Text><Text style={styles.chatWelcomeText}>安排计划、整理待办，或从一个问题开始聊。</Text></View>}
        {chatMessages.map(message => <React.Fragment key={message.id}><View style={[styles.chatMessageRow, message.role === 'user' && styles.chatUserRow]}><View style={[styles.chatBubble, message.role === 'user' ? styles.chatUserBubble : styles.chatAssistantBubble]}>{message.role === 'user' ? <Text style={[styles.chatMessageText, styles.chatUserText]}>{message.content}</Text> : <>{message.content ? <MarkdownStream style={chatMarkdownStyles} streaming={Boolean(message.streaming)} cursorColor={green}>{message.content}</MarkdownStream> : message.streaming ? <ActivityIndicator size="small" color={green} /> : null}{!!message.toolCalls?.length && <View style={{ marginTop: 6 }}>{message.toolCalls.map(call => <Text key={call.id} style={{ color: '#666666', fontSize: 11, marginTop: 3 }}>{call.status === 'started' ? '正在调用' : call.status === 'failed' ? '调用失败' : '已调用'} · {call.name}</Text>)}</View>}</>}</View></View>{contextUsagePercent >= 90 && message.id === lastAssistantMessageId && !message.streaming && !!message.content.trim() && <Text style={styles.chatLimitNotice}>当前会话快到上限了，建议新建会话继续。</Text>}</React.Fragment>)}
      </ScrollView>
      {!!chatError && <Text style={styles.chatError}>{chatError}</Text>}
      <View style={styles.chatComposer}><TextInput value={chatDraft} onChangeText={setChatDraft} placeholder="发消息给纪灵…" style={styles.chatInput} multiline maxLength={4000} editable={!chatSending} onSubmitEditing={sendChat} blurOnSubmit={false} /><Pressable onPress={sendChat} disabled={!chatDraft.trim() || chatSending} style={[styles.chatSend, (!chatDraft.trim() || chatSending) && styles.chatSendDisabled]}><Text style={styles.chatSendText}>↑</Text></Pressable></View>

    </KeyboardAvoidingView> : <View style={{ flex: 1 }}>
      {profileSubpage && <View style={styles.profileSubpageHeader}><Pressable onPress={goBack} hitSlop={10}><Text style={styles.profileSubpageBack}>‹</Text></Pressable><Text style={styles.profileSubpageTitle}>{profileSubpage}</Text><View style={{ width: 22 }} /></View>}
      <ScrollView contentContainerStyle={styles.content}>
      {!profileSubpage && <>
      <View style={styles.profileHero}><View style={styles.profileAvatar}><Text style={styles.profileAvatarText}>我</Text></View><View style={styles.profileHeroDetails}><Text style={styles.profileName}>{account?.nickname || (account?.phone ? `${account.phone.slice(-4)}用户` : '时纪流用户')}</Text><Text style={styles.profilePhone}>{account?.phone || '账号信息加载中'}</Text><Text style={styles.profileId}>账号 ID：{account?.id ?? '—'}</Text></View></View>
      <Text style={styles.profileSectionTitle}>设置</Text><View style={styles.profileCard}><Pressable onPress={() => navigateProfileSubpage('设置')} style={[styles.profileMenuRow, styles.profileMenuRowLast]}><Text style={styles.profileMenuIcon}>⚙</Text><Text style={styles.profileMenuLabel}>设置</Text><Text style={styles.profileChevronSmall}>›</Text></Pressable></View>
      </>}
      {profileSubpage === '设置' && <><Text style={styles.profileSectionTitle}>设置</Text><View style={styles.profileCard}>{(['账号与安全', '邮箱绑定', '实名认证', '关于', '个人信息清单', '第三方共享清单'] as const).map((entry, index) => <Pressable key={entry} onPress={() => navigateProfileSubpage(entry)} style={[styles.profileMenuRow, index === 5 && styles.profileMenuRowLast]}><Text style={styles.profileMenuIcon}>{['◇', '✉', '✓', 'ⓘ', '▤', '↗'][index]}</Text><Text style={styles.profileMenuLabel}>{entry}</Text><Text style={styles.profileMenuValue}>{entry === '邮箱绑定' ? account?.email || '未绑定' : entry === '实名认证' ? account?.real_name_verified ? account.real_name || '已认证' : '未认证' : ''}</Text><Text style={styles.profileChevronSmall}>›</Text></Pressable>)}</View><Pressable style={styles.logoutButton} onPress={() => Alert.alert('撤回隐私同意', '撤回后将退出账号并停止使用需要个人信息的服务。要继续吗？', [{ text: '取消', style: 'cancel' }, { text: '撤回并退出', style: 'destructive', onPress: () => void withdrawPrivacyConsent() }])}><Text style={styles.logoutText}>撤回隐私同意</Text></Pressable><Pressable style={styles.logoutButton} onPress={() => void clearLocalSession()}><Text style={styles.logoutText}>退出登录</Text></Pressable></>}
      {profileSubpage === '账号与安全' && <><Text style={styles.profileSectionTitle}>账号资料</Text><View style={styles.profileCard}><Pressable onPress={() => navigateProfileSubpage('昵称修改')} style={styles.profileRow}><Text style={styles.profileLabel}>昵称</Text><Text style={styles.profileValue}>{account?.nickname || '—'}  ›</Text></Pressable><Pressable onPress={() => navigateProfileSubpage('手机号修改')} style={styles.profileRow}><Text style={styles.profileLabel}>手机号</Text><Text style={styles.profileValue}>{account?.phone || '—'}  ›</Text></Pressable><View style={[styles.profileRow, { borderBottomWidth: 0 }]}><Text style={styles.profileLabel}>账号 ID</Text><Text style={styles.profileValue}>{account?.id ?? '—'}</Text></View></View><Text style={styles.profileSectionTitle}>账号注销</Text><View style={styles.dangerZone}><View style={styles.dangerCopy}><Text style={styles.dangerTitle}>注销账号</Text><Text style={styles.dangerDescription}>永久删除账号和关联数据</Text></View><Pressable style={styles.dangerButton} onPress={requestAccountDeletion}><Text style={styles.dangerButtonText}>注销</Text></Pressable></View></>}
      {profileSubpage === '昵称修改' && <><Text style={styles.profileSectionTitle}>昵称</Text><View style={styles.profileCard}><TextInput value={nicknameDraft} onChangeText={setNicknameDraft} maxLength={20} placeholder="请输入昵称" style={styles.profileInput} /><Text style={styles.profileCaption}>{nicknameCoolingDown && nicknameAvailableAt ? `下次可修改：${nicknameAvailableAt.toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}。昵称每 3 天可修改一次。` : '昵称每 3 天可修改一次。默认昵称为手机号后四位加“用户”。'}</Text>{!!nicknameHint && <Text style={[styles.profileHint, nicknameHint.includes('更新') && { color: green }]}>{nicknameHint}</Text>}<Pressable disabled={!nicknameDraft.trim() || nicknameBusy || nicknameCoolingDown} onPress={updateNickname} style={[styles.profileAction, (nicknameBusy || nicknameCoolingDown || !nicknameDraft.trim()) && styles.profileActionDisabled]}><Text style={styles.profileActionText}>{nicknameBusy ? '保存中…' : '保存昵称'}</Text></Pressable></View></>}
      {profileSubpage === '手机号修改' && <><Text style={styles.profileSectionTitle}>当前手机号</Text><View style={styles.profileCard}><View style={[styles.profileRow, { borderBottomWidth: 0 }]}><Text style={styles.profileLabel}>手机号</Text><Text style={styles.profileValue}>{account?.phone || '—'}</Text></View></View><Text style={styles.profileSectionTitle}>新手机号</Text><View style={styles.profileCard}><TextInput value={phoneDraft} onChangeText={setPhoneDraft} keyboardType="phone-pad" placeholder="请输入新手机号" style={styles.profileInput} /><View style={styles.emailBindRow}><TextInput value={currentPhoneCode} onChangeText={setCurrentPhoneCode} keyboardType="number-pad" placeholder="当前手机号验证码" style={[styles.profileInput, styles.emailCodeInput]} /><Pressable disabled={phoneBusy || currentPhoneCooldown > 0} onPress={() => void requestPhoneChangeCode('current')} style={[styles.profileAction, (phoneBusy || currentPhoneCooldown > 0) && styles.profileActionDisabled]}><Text style={styles.profileActionText}>{currentPhoneCooldown ? `${currentPhoneCooldown} 秒` : '获取验证码'}</Text></Pressable></View><View style={styles.emailBindRow}><TextInput value={newPhoneCode} onChangeText={setNewPhoneCode} keyboardType="number-pad" placeholder="新手机号验证码" style={[styles.profileInput, styles.emailCodeInput]} /><Pressable disabled={!phoneDraft.trim() || phoneBusy || newPhoneCooldown > 0} onPress={() => void requestPhoneChangeCode('new')} style={[styles.profileAction, (!phoneDraft.trim() || phoneBusy || newPhoneCooldown > 0) && styles.profileActionDisabled]}><Text style={styles.profileActionText}>{newPhoneCooldown ? `${newPhoneCooldown} 秒` : '获取验证码'}</Text></Pressable></View><Text style={styles.profileCaption}>验证码将分别发送到当前手机号和新手机号。</Text>{!!phoneHint && <Text style={[styles.profileHint, phoneHint.includes('已更新') && { color: green }]}>{phoneHint}</Text>}<Pressable disabled={!phoneDraft.trim() || !currentPhoneCode.trim() || !newPhoneCode.trim() || phoneBusy} onPress={changePhone} style={[styles.profileAction, styles.bindEmailButton, (!phoneDraft.trim() || !currentPhoneCode.trim() || !newPhoneCode.trim() || phoneBusy) && styles.profileActionDisabled]}><Text style={styles.profileActionText}>{phoneBusy ? '处理中…' : '验证并修改手机号'}</Text></Pressable><Pressable onPress={goBack} style={styles.profileAction}><Text style={styles.profileActionText}>取消</Text></Pressable></View></>}
      {profileSubpage === '邮箱绑定' && <><Text style={styles.profileSectionTitle}>邮箱绑定</Text><View style={styles.profileCard}>
        {account?.email && !emailEditing ? <><View style={[styles.profileRow, { borderBottomWidth: 0 }]}><Text style={styles.profileLabel}>已绑定邮箱</Text><Text style={styles.profileValue}>{account.email}</Text></View><Pressable onPress={() => { setEmailDraft(''); setEmailCode(''); setEmailHint(''); setEmailEditing(true); }} style={styles.profileAction}><Text style={styles.profileActionText}>修改邮箱</Text></Pressable></> : <>
          <TextInput value={emailDraft} onChangeText={setEmailDraft} autoCapitalize="none" keyboardType="email-address" placeholder="请输入邮箱地址" style={styles.profileInput} />
          <View style={styles.emailBindRow}><TextInput value={emailCode} onChangeText={setEmailCode} keyboardType="number-pad" placeholder="邮箱验证码" style={[styles.profileInput, styles.emailCodeInput]} /><Pressable disabled={!emailDraft.trim() || emailBusy || emailCodeCooldown > 0} onPress={requestEmailBindingCode} style={[styles.profileAction, (!emailDraft.trim() || emailBusy || emailCodeCooldown > 0) && styles.profileActionDisabled]}><Text style={styles.profileActionText}>{emailBusy ? '处理中…' : emailCodeCooldown > 0 ? `${emailCodeCooldown} 秒后重试` : '获取验证码'}</Text></Pressable></View>
          {!!emailHint && <Text style={[styles.profileHint, emailHint.includes('成功') && { color: green }]}>{emailHint}</Text>}
          <Pressable disabled={!emailDraft.trim() || !emailCode.trim() || emailBusy} onPress={bindEmail} style={[styles.profileAction, styles.bindEmailButton, (!emailDraft.trim() || !emailCode.trim() || emailBusy) && styles.profileActionDisabled]}><Text style={styles.profileActionText}>确认绑定</Text></Pressable>
          {!!account?.email && <Pressable onPress={() => { setEmailEditing(false); setEmailDraft(''); setEmailCode(''); setEmailHint(''); }} style={styles.profileAction}><Text style={styles.profileActionText}>取消</Text></Pressable>}
        </>}
      </View></>}
      {profileSubpage === '实名认证' && <><Text style={styles.profileSectionTitle}>实名认证</Text><View style={styles.profileCard}>
        {account?.real_name_verified && <><View style={styles.profileRow}><Text style={styles.profileLabel}>真实姓名</Text><Text style={styles.profileValue}>{account.real_name || '—'}</Text></View><View style={styles.profileRow}><Text style={styles.profileLabel}>身份证号</Text><Text style={styles.profileValue}>{account.real_name_id_number_masked || '—'}</Text></View></>}
        <View style={[styles.profileRow, !account?.real_name_verified && { borderBottomWidth: 0 }]}><Text style={styles.profileLabel}>认证状态</Text><Text style={[styles.profileValue, account?.real_name_verified && { color: green }]}>{account?.real_name_verified ? '已认证' : account?.real_name_status === 'pending' ? '认证处理中' : account?.real_name_configured ? '未认证' : '暂不可用'}</Text></View>
        {!account?.real_name_verified && <Text style={styles.profileCaption}>{account?.real_name_configured ? '提交姓名与身份证信息后，需要完成一次人脸活体认证。' : '认证服务尚未在当前后端配置完成。'}</Text>}
        {!account?.real_name_verified && account?.real_name_configured && <View style={styles.realNameActions}>{account?.real_name_status !== 'pending' ? <Pressable onPress={() => { setRealName(''); setIdNumber(''); setMetaInfo(null); setRealNameModal(true); }} style={[styles.profileAction, { flex: 1 }]}><Text style={styles.profileActionText}>开始认证</Text></Pressable> : <Pressable disabled={realNameBusy} onPress={() => void refreshRealNameStatus()} style={[styles.profileAction, styles.realNameRefresh, { flex: 1 }]}><Text style={styles.profileActionText}>{realNameBusy ? '查询中…' : '查询认证结果'}</Text></Pressable>}</View>}
      </View></>}
      {profileSubpage === '个人信息清单' && <><Text style={styles.profileSectionTitle}>已收集个人信息清单</Text><PrivacyDisclosureScreen kind="collected" /></>}
      {profileSubpage === '第三方共享清单' && <><Text style={styles.profileSectionTitle}>与第三方共享个人信息清单</Text><PrivacyDisclosureScreen kind="shared" /></>}
      {profileSubpage === '关于' && <><Text style={styles.profileSectionTitle}>关于</Text><View style={styles.profileCard}><View style={styles.profileRow}><Text style={styles.profileLabel}>时纪流 · ChronoFlow</Text><Text style={styles.profileValue}>版本 1.0.0</Text></View><Pressable onPress={() => setLegalPage('terms')} style={styles.profileRow}><Text style={styles.profileLabel}>用户协议</Text><Text style={styles.profileValue}>查看 ›</Text></Pressable><Pressable onPress={() => setLegalPage('privacy')} style={styles.profileRow}><Text style={styles.profileLabel}>隐私政策</Text><Text style={styles.profileValue}>查看 ›</Text></Pressable>{APP_FILING_NUMBER ? <Pressable onPress={() => setLegalPage('filing')} style={[styles.profileRow, { borderBottomWidth: 0 }]}><Text style={styles.profileLabel}>APP备案号</Text><Text style={styles.profileValue}>{APP_FILING_NUMBER} ↗</Text></Pressable> : <View style={[styles.profileRow, { borderBottomWidth: 0 }]}><Text style={styles.profileLabel}>APP备案号</Text><Text style={styles.profileValue}>待完成备案</Text></View>}</View></>}
      </ScrollView>
    </View>}
    <View style={styles.bottomNav}>{(['日历', '待办', '纪灵', '我的'] as const).map(name => <Pressable key={name} onPress={() => navigateTab(name)} style={styles.navItem} hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }} pressRetentionOffset={{ top: 18, bottom: 18, left: 18, right: 18 }} accessibilityRole="tab" accessibilityState={{ selected: tab === name }} accessibilityLabel={name === '日历' ? '首页' : name}><View style={styles.navIconFrame}><ToolbarGlyph name={name === '日历' ? 'home' : name === '待办' ? 'todo' : name === '纪灵' ? 'chat' : 'profile'} color={tab === name ? green : '#999999'} /></View><Text style={[styles.navText, tab === name && styles.navActive]}>{name === '日历' ? '首页' : name}</Text></Pressable>)}</View>

    <Modal visible={chatHistoryVisible} transparent animationType="none" statusBarTranslucent={false} onRequestClose={closeChatHistory}><View style={styles.chatDrawerBackdrop}><Animated.View style={[styles.chatDrawerPanel, { width: chatHistoryDrawerWidth, transform: [{ translateX: chatHistoryTranslateX }] }]}><SafeAreaView style={{ flex: 1, paddingTop: Platform.OS === 'android' ? 30 : 0 }}><View style={styles.chatHistoryHeader}><View><Text style={styles.chatHistoryTitle}>历史会话</Text><Text style={styles.chatHistorySubtitle}>你的纪灵对话</Text></View><Pressable onPress={closeChatHistory} hitSlop={10} style={styles.chatDrawerClose}><Text style={styles.closeText}>×</Text></Pressable></View><Pressable onPress={() => void startNewChat()} disabled={chatSending} style={styles.chatDrawerNewButton}><ToolbarGlyph name="new" /><Text style={styles.chatDrawerNewText}>开启新会话</Text></Pressable><Text style={styles.chatHistorySectionLabel}>最近</Text>{chatHistoryLoading ? <ActivityIndicator color={green} /> : <ScrollView showsVerticalScrollIndicator={false}>{chatConversations.length === 0 ? <Text style={styles.chatHistoryEmpty}>还没有历史会话</Text> : chatConversations.map(item => <View key={item.id} style={[styles.chatHistoryItem, item.id === activeConversationId && styles.chatHistoryItemActive]}><Pressable onPress={() => void selectChatConversation(item.id)} style={styles.chatHistoryItemMain}><Text numberOfLines={1} style={styles.chatHistoryItemTitle}>{item.title}</Text><Text style={styles.chatHistoryItemMeta}>{item.message_count} 条消息 · {new Date(item.updated_at).toLocaleDateString('zh-CN')}</Text></Pressable><Pressable onPress={() => deleteChatConversation(item)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`删除会话：${item.title}`} style={styles.chatHistoryDelete}><Text style={styles.chatHistoryDeleteText}>删除</Text></Pressable></View>)}</ScrollView>}</SafeAreaView></Animated.View><Pressable style={styles.chatDrawerScrim} onPress={closeChatHistory} /></View></Modal>
    <Modal visible={editor} animationType="slide" onRequestClose={() => setEditor(false)}><SafeAreaView style={styles.modalSafe}><KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}><View style={styles.formHeader}><Pressable onPress={() => setEditor(false)}><Text style={styles.closeText}>取消</Text></Pressable><Text style={styles.formTitle}>{editing ? '编辑日程' : '新建日程'}</Text><Pressable onPress={saveEvent}><Text style={styles.saveText}>保存</Text></Pressable></View><ScrollView contentContainerStyle={styles.formContent}><Text style={styles.formLabel}>日程名称</Text><TextInput value={title} onChangeText={setTitle} placeholder="例如：和朋友喝咖啡" style={styles.formInput} autoFocus />
      <Text style={styles.formLabel}>日期和时间</Text><View style={styles.dateTimeRow}><Pressable style={styles.dateTimeButton} onPress={() => openDateTimePicker('startDate')}><Text style={styles.dateTimeCaption}>日期</Text><Text style={styles.dateTimeValue}>{startDateLabel}</Text></Pressable><Pressable style={styles.dateTimeButton} onPress={() => openDateTimePicker('startTime')}><Text style={styles.dateTimeCaption}>时间</Text><Text style={styles.dateTimeValue}>{startTimeLabel}</Text></Pressable></View>
      <Text style={styles.formLabel}>备注</Text><TextInput value={notes} onChangeText={setNotes} placeholder="添加一点说明" multiline style={[styles.formInput, styles.multiline]} />
      <Text style={styles.formLabel}>地图选点 · 必填</Text><Pressable style={styles.mapButton} onPress={() => void openMapPicker()}><Text style={styles.mapPin}>⌖</Text><Text style={styles.mapButtonText}>{place?.name ? `地图位置：${place.name}` : '搜索或选择地图位置'}</Text><Text style={styles.chevron}>›</Text></Pressable><Text style={styles.formLabel}>详细地址 · 选填</Text><TextInput value={manualAddress} onChangeText={setManualAddress} placeholder="选点不够精确时，可填写门牌号等详细地址" style={styles.formInput} />{!!place && <Pressable onPress={() => setPlace(null)}><Text style={styles.clearPlace}>重新选择地图位置</Text></Pressable>}
      <View style={styles.formToggleRow}><View><Text style={styles.formLabelNoMargin}>重复</Text><Text style={styles.helper}>按规则自动出现在日历中</Text></View><Pressable onPress={() => setRepeat(!repeat)} style={[styles.switch, repeat && styles.switchOn]}><View style={[styles.switchKnob, repeat && styles.switchKnobOn]} /></Pressable></View>
      {repeat && <View style={styles.recurBox}><Text style={styles.helper}>每隔</Text><View style={styles.recurRow}><TextInput value={repeatEvery} onChangeText={setRepeatEvery} keyboardType="number-pad" style={[styles.formInput, { width: 70, textAlign: 'center' }]} />{(['day', 'week', 'month', 'year'] as const).map((unit, i) => <Pressable key={unit} onPress={() => setRepeatUnit(unit)} style={[styles.unitChip, repeatUnit === unit && styles.unitChipActive]}><Text style={[styles.unitText, repeatUnit === unit && styles.unitTextActive]}>{['天', '周', '月', '年'][i]}</Text></Pressable>)}</View>
        <Text style={styles.formLabel}>结束条件</Text><View style={styles.recurRow}>{(['date', 'count'] as const).map((t, i) => <Pressable key={t} onPress={() => chooseRecurrenceEndType(t)} style={[styles.unitChip, endType === t && styles.unitChipActive]}><Text style={[styles.unitText, endType === t && styles.unitTextActive]}>{['指定日期', '指定次数'][i]}</Text></Pressable>)}</View>{endType === 'date' ? <Pressable style={styles.dateTimeButton} onPress={() => openDateTimePicker('recurrenceEnd')}><Text style={styles.dateTimeCaption}>结束日期</Text><Text style={styles.dateTimeValue}>{recurrenceEndDateLabel}</Text></Pressable> : <TextInput value={endValue} onChangeText={setEndValue} placeholder="重复次数" keyboardType="number-pad" style={styles.formInput} />}</View>}
      <Text style={styles.formLabel}>提醒（提前分钟数，0 表示准时）</Text><TextInput value={reminder} onChangeText={setReminder} keyboardType="number-pad" placeholder="例如 10" style={styles.formInput} />
      </ScrollView></KeyboardAvoidingView></SafeAreaView></Modal>
    <DateTimePickerSheet target={pickerTarget} value={pickerValue} minimumDate={pickerTarget === 'recurrenceEnd' ? recurrenceEndMinimum : undefined} onChange={setPickerValue} onCancel={() => setPickerTarget(null)} onConfirm={() => { applyPickerValue(pickerValue); setPickerTarget(null); }} />
    <Modal visible={realNameModal} animationType="slide" onRequestClose={() => setRealNameModal(false)}><SafeAreaView style={styles.modalSafe}><KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}><View style={styles.formHeader}><Pressable onPress={() => setRealNameModal(false)}><Text style={styles.closeText}>取消</Text></Pressable><Text style={styles.formTitle}>实名认证</Text><View style={{ width: 28 }} /></View><ScrollView contentContainerStyle={styles.formContent} keyboardShouldPersistTaps="handled"><Text style={styles.profileCaption}>信息将加密保存，仅用于阿里云实人认证。设备信息将在本机安全读取，认证页面会在应用内打开。</Text><Text style={styles.formLabel}>真实姓名</Text><TextInput value={realName} onChangeText={setRealName} placeholder="请输入身份证上的姓名" style={styles.formInput} autoComplete="name" /><Text style={styles.formLabel}>身份证号码</Text><TextInput value={idNumber} onChangeText={setIdNumber} placeholder="请输入 18 位身份证号码" style={styles.formInput} autoCapitalize="characters" maxLength={18} /><WebView source={{ html: cloudAuthMetaInfoHtml, baseUrl: 'https://aliyundoc.com' }} javaScriptEnabled originWhitelist={['https://*', 'http://*']} style={{ width: 1, height: 1, opacity: 0 }} onMessage={event => { try { const value = JSON.parse(event.nativeEvent.data); if (value.error) { setMetaInfo(null); Alert.alert('设备校验不可用', value.error); return; } setMetaInfo(typeof value === 'string' ? JSON.parse(value) : value); } catch { setMetaInfo(null); } }} /><Text style={styles.profileCaption}>设备信息：{metaInfo ? '已就绪' : '正在安全加载…'}</Text><Pressable disabled={realNameBusy || !realName.trim() || idNumber.length !== 18 || !metaInfo} onPress={confirmRealNameProcessing} style={[styles.primary, (realNameBusy || !realName.trim() || idNumber.length !== 18 || !metaInfo) && styles.profileActionDisabled]}><Text style={styles.primaryText}>{realNameBusy ? '正在发起…' : '继续进行人脸认证'}</Text></Pressable></ScrollView></KeyboardAvoidingView></SafeAreaView></Modal>
    <Modal visible={realNameWebVisible} animationType="slide" onRequestClose={() => { setRealNameWebVisible(false); void refreshRealNameStatus(false); }}><SafeAreaView style={styles.modalSafe}><View style={styles.formHeader}><Pressable onPress={() => { setRealNameWebVisible(false); void refreshRealNameStatus(false); }}><Text style={styles.closeText}>返回</Text></Pressable><Text style={styles.formTitle}>人脸认证</Text><Pressable disabled={realNameBusy} onPress={() => void refreshRealNameStatus()}><Text style={styles.saveText}>{realNameBusy ? '查询中…' : '查询结果'}</Text></Pressable></View><WebView source={{ uri: certifyUrl }} javaScriptEnabled domStorageEnabled sharedCookiesEnabled mediaPlaybackRequiresUserAction={false} allowsInlineMediaPlayback originWhitelist={['https://*', 'http://*']} onShouldStartLoadWithRequest={request => { if (realNameReturnUrl && request.url.startsWith(realNameReturnUrl)) { void refreshRealNameStatus(false); return false; } return true; }} style={styles.realNameWebView} /><Text style={styles.certifyHint}>{certifyHint}</Text></SafeAreaView></Modal>
    {mapVisible && <MapPicker visible onClose={() => setMapVisible(false)} onPick={setPlace} />}
    <Modal visible={legalPage !== null} animationType="slide" statusBarTranslucent={Platform.OS === 'android'} onRequestClose={closeLegalPage}>
      <SafeAreaView style={[styles.legalWebSafe, { paddingTop: Platform.OS === 'android' ? NativeStatusBar.currentHeight ?? 24 : 0 }]}>
        <View style={styles.legalWebHeader}><Pressable onPress={closeLegalPage} hitSlop={10} style={styles.legalWebBack}><Text style={styles.legalWebBackText}>‹</Text></Pressable><Text style={styles.legalWebTitle}>{legalPage ? LEGAL_PAGE_TITLES[legalPage] : ''}</Text><View style={styles.legalWebBack} /></View>
        {legalPage && <WebView key={legalPage} source={{ uri: LEGAL_PAGE_URLS[legalPage] }} originWhitelist={['https://*']} style={styles.legalWebView} />}
      </SafeAreaView>
    </Modal>
    <Modal visible={consentPrompt !== null} transparent animationType="fade" onRequestClose={() => setConsentPrompt(null)}>
      <View style={styles.promptBackdrop}><Pressable style={StyleSheet.absoluteFill} onPress={() => setConsentPrompt(null)} /><View style={styles.promptCard}>
        <View style={[styles.promptEyebrow, consentPrompt === 'realname' && styles.dangerEyebrow]}><Text style={[styles.promptEyebrowText, consentPrompt === 'realname' && styles.dangerText]}>{consentPrompt === 'map' ? '地图服务' : '敏感个人信息'}</Text></View>
        <Text style={styles.promptTitle}>{consentPrompt === 'map' ? '使用高德地图' : '实名认证单独授权'}</Text>
        <Text style={styles.promptBody}>{consentPrompt === 'map' ? '地图和地点搜索由北京高德图强科技有限公司提供。搜索词及你手动选择的地点坐标会发送给高德，用于返回地图和地点结果。本应用不调用终端 GPS 定位接口。' : '为核验身份，你的姓名、身份证号码和认证设备信息会提交给时纪流运营主体及阿里云智能核身；认证过程中可能处理人脸图像或视频。实名认证为可选功能，不影响日历、待办和聊天。'}</Text>
        <Text onPress={openPrivacyFromPrompt} style={styles.promptLink}>查看隐私政策</Text>
        <View style={styles.promptActions}><Pressable style={styles.promptSecondary} onPress={() => setConsentPrompt(null)}><Text style={styles.promptSecondaryText}>{consentPrompt === 'map' ? '暂不使用' : '暂不认证'}</Text></Pressable><Pressable style={styles.promptPrimary} onPress={() => { const prompt = consentPrompt; setConsentPrompt(null); if (prompt === 'map') { void AsyncStorage.setItem(AMAP_CONSENT_KEY, '1'); setMapVisible(true); } else if (prompt === 'realname') void startRealNameVerification(); }}><Text style={styles.promptPrimaryText}>{consentPrompt === 'map' ? '同意并继续' : '同意并认证'}</Text></Pressable></View>
      </View></View>
    </Modal>
    <Modal visible={deletePromptVisible} transparent animationType="fade" onRequestClose={() => { if (!deleteBusy) setDeletePromptVisible(false); }}>
      <View style={styles.promptBackdrop}><Pressable style={StyleSheet.absoluteFill} onPress={() => !deleteBusy && setDeletePromptVisible(false)} /><View style={styles.promptCard}>
        <View style={[styles.promptEyebrow, styles.dangerEyebrow]}><Text style={[styles.promptEyebrowText, styles.dangerText]}>不可撤销操作</Text></View>
        <Text style={styles.promptTitle}>确认注销账号？</Text><Text style={styles.promptBody}>账号及关联的日程、待办、聊天、邮箱绑定和实名认证资料将被删除。注销后无法恢复，依法需保留的记录除外。</Text>
        <View style={styles.promptActions}><Pressable disabled={deleteBusy} style={styles.promptSecondary} onPress={() => setDeletePromptVisible(false)}><Text style={styles.promptSecondaryText}>再想想</Text></Pressable><Pressable disabled={deleteBusy} style={[styles.promptDanger, deleteBusy && styles.profileActionDisabled]} onPress={() => void confirmAccountDeletion()}><Text style={styles.promptDangerText}>{deleteBusy ? '处理中…' : '确认注销'}</Text></Pressable></View>
      </View></View>
    </Modal>
  </SafeAreaView>;
}
