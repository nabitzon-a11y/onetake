'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Award,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCopy,
  Cpu,
  Download,
  Film,
  Flame,
  Globe,
  Loader2,
  LogOut,
  MessageCircle,
  Pin,
  Play,
  PlusCircle,
  Search,
  Send,
  Share2,
  ShieldCheck,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Trophy,
  Upload,
  User,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { api, getAuthToken, setAuthToken } from '@/lib/apiClient';
import {
  CLIP_RULES,
  CONTEST,
  DATASET_PACK,
  DEMO_MODE_ALLOWED,
  MISSION_BOUNTY,
  MISSION_BOUNTY_TIERS,
  PASS,
  type DatasetCategory,
} from '@/lib/constants';
import {
  DEFAULT_LOCALE,
  SUPPORTED_LOCALES,
  formatKind,
  formatViewpoint,
  getDict,
  getUiExtras,
  pickLocalized,
} from '@/lib/i18n';
import {
  PRO_PASS_META,
  detectEnvironment,
  executeU2APayment,
  signInDemo,
  signInWithPi,
} from '@/lib/piSdk';
import { inspectLocalVideo, type VideoQualityMetrics } from '@/lib/videoClient';
import type {
  ActionClip,
  DatasetPackId,
  LedgerEntry,
  Locale,
  MissionKind,
  OneTakeMission,
  OneTakeUser,
  PaymentsMode,
  ViewpointMode,
} from '@/types';

type NavTab = 'missions' | 'feed' | 'contest' | 'solohost' | 'pass';

interface MePayload {
  user: OneTakeUser | null;
  isPro: boolean;
  dailyFreeLeft: number;
  paymentsMode: PaymentsMode;
  ledger: LedgerEntry[];
}

interface SoloHostPayload {
  schema: string;
  compatibleTargets: string[];
  category?: DatasetCategory;
  categoryCounts?: Record<DatasetCategory, number>;
  verifiedCount: number;
  unlocked: boolean;
  unlockedPacks?: string[];
  unlockedClipIds?: string[];
  packLimits?: { category: number; all: number };
  singleClipPricePi?: number;
  sampleLimit: number;
  clipCatalog?: Array<{
    id: string;
    title: string;
    viewpoint: string;
    durationSec: number;
    qualityScore: number;
    unlocked: boolean;
  }>;
  records: Array<Record<string, unknown>>;
}

function OneTakeLogoMark({ className = 'h-full w-full' }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-hidden="true">
      <rect x="12" y="12" width="76" height="76" rx="13" stroke="currentColor" strokeWidth="5.2" />
      <polygon points="25.5,36.5 33.5,29.8 40,29.8 40,70.2 31.8,70.2 31.8,39.8 25.5,44.4" fill="currentColor" />
      <path
        d="M50.5 32.5 C50.5 30.2 53 28.8 54.9 30.1 L76.8 47.6 C78.4 48.8 78.4 51.2 76.8 52.4 L54.9 69.9 C53 71.2 50.5 69.8 50.5 67.5 Z"
        fill="currentColor"
      />
    </svg>
  );
}

export default function OneTakeApp() {
  const [locale, setLocale] = useState<Locale>(DEFAULT_LOCALE);
  const t = useMemo(() => getDict(locale), [locale]);
  const u = useMemo(() => getUiExtras(locale), [locale]);

  const [tab, setTab] = useState<NavTab>('feed');
  const [missionFilter, setMissionFilter] = useState<'all' | MissionKind>('all');
  const [feedFilter, setFeedFilter] = useState<'all' | 'pending' | 'verified'>('all');
  const [feedSort, setFeedSort] = useState<'popular' | 'latest'>('latest');
  const [feedSearch, setFeedSearch] = useState('');
  const [feedCategory, setFeedCategory] = useState<'all' | 'hand' | 'daily' | 'wellness' | 'contest' | 'bounty'>('all');
  const [feedVisibleCount, setFeedVisibleCount] = useState(9);
  const [activeFeedClipId, setActiveFeedClipId] = useState<string | null>(null);
  const [myRoomOpen, setMyRoomOpen] = useState(false);
  const [myRoomFilter, setMyRoomFilter] = useState<'all' | 'verified' | 'pending' | 'rejected'>('all');
  const [pinnedClipId, setPinnedClipId] = useState<string | null>(null);
  const playingVideoRef = useRef<HTMLVideoElement | null>(null);
  const [datasetCategory, setDatasetCategory] = useState<DatasetCategory>('all');
  const [marketSubTab, setMarketSubTab] = useState<'packs' | 'single' | 'api'>('packs');
  const [passSubTab, setPassSubTab] = useState<'plus' | 'order' | 'stats'>('plus');
  const [infoModal, setInfoModal] = useState<'rewards' | 'privacy' | 'terms' | null>(null);
  const [watchedSecondsByClip, setWatchedSecondsByClip] = useState<Record<string, number>>({});

  const [user, setUser] = useState<OneTakeUser | null>(null);
  const [isPro, setIsPro] = useState(false);
  const [dailyFreeLeft, setDailyFreeLeft] = useState(PASS.FREE_DAILY_CLIPS);
  const [paymentsMode, setPaymentsMode] = useState<PaymentsMode>('mock');
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);

  const [missions, setMissions] = useState<OneTakeMission[]>([]);
  const [clips, setClips] = useState<ActionClip[]>([]);
  const [soloHostData, setSoloHostData] = useState<SoloHostPayload | null>(null);

  const [busyAuth, setBusyAuth] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [booting, setBooting] = useState(true);

  // Capture Modal State
  const [activeMission, setActiveMission] = useState<OneTakeMission | null>(null);
  const [clipTitle, setClipTitle] = useState('');
  const [viewpoint, setViewpoint] = useState<ViewpointMode>('egocentric_hand');
  const [durationSec, setDurationSec] = useState<number>(8.5);
  const [thumbUrl, setThumbUrl] = useState<string | null>(null);
  const [frameSamples, setFrameSamples] = useState<string[]>([]);
  const [videoMetrics, setVideoMetrics] = useState<VideoQualityMetrics | null>(null);
  const [videoSelectedName, setVideoSelectedName] = useState<string | null>(null);
  const [selectedVideoFile, setSelectedVideoFile] = useState<File | null>(null);
  const [previewVideoUrl, setPreviewVideoUrl] = useState<string | null>(null);
  const [consentChecked, setConsentChecked] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [submitStage, setSubmitStage] = useState<'idle' | 'paying' | 'uploading' | 'analyzing'>('idle');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [latestClip, setLatestClip] = useState<ActionClip | null>(null);
  const [camOpen, setCamOpen] = useState(false);
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [muteAudio, setMuteAudio] = useState(false);
  const [contestSlide, setContestSlide] = useState<0 | 1>(0);
  const [contestDragX, setContestDragX] = useState(0);
  const [contestDragging, setContestDragging] = useState(false);
  const [contestDetailsOpen, setContestDetailsOpen] = useState(false);
  const contestTouchStartXRef = useRef<number | null>(null);
  const contestTouchStartYRef = useRef<number | null>(null);
  const [busyDelete, setBusyDelete] = useState(false);
  const [confirmDeleteClip, setConfirmDeleteClip] = useState<ActionClip | null>(null);
  const [deletingClipId, setDeletingClipId] = useState<string | null>(null);
  const [savingClipId, setSavingClipId] = useState<string | null>(null);
  const [commentsClipId, setCommentsClipId] = useState<string | null>(null);
  const [commentInput, setCommentInput] = useState('');
  const [busyComment, setBusyComment] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recSec, setRecSec] = useState(0);
  const [countdownSec, setCountdownSec] = useState<number | null>(null);
  const [timerSec, setTimerSec] = useState<0 | 3 | 5 | 10>(3);
  const [showGrid, setShowGrid] = useState(true);
  const liveVideoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const playerTouchStartYRef = useRef<number | null>(null);
  const playerTouchStartXRef = useRef<number | null>(null);
  const playerWheelLockRef = useRef<number>(0);
  const [playerDragY, setPlayerDragY] = useState(0);
  const [playerDragging, setPlayerDragging] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const countdownTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // SoloHost copy state
  const [copiedApi, setCopiedApi] = useState(false);

  // Custom Bounty Form State
  const [bountyTitle, setBountyTitle] = useState('');
  const [bountyInstr, setBountyInstr] = useState('');
  const [bountyVp, setBountyVp] = useState<ViewpointMode>('static_third_person');
  const [bountyPi, setBountyPi] = useState<number>(MISSION_BOUNTY.DEFAULT_PI);
  const [busyPay, setBusyPay] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3200);
  }, []);

  const loadSoloHost = useCallback(async (category: DatasetCategory) => {
    try {
      const shRes = await api<SoloHostPayload>(`/api/solohost/export?category=${category}`);
      setSoloHostData(shRes);
    } catch {
      /* best-effort */
    }
  }, []);

  const loadAll = useCallback(async () => {
    try {
      const hasToken = Boolean(getAuthToken());
      if (!hasToken) {
        const meRes = await api<MePayload>('/api/me');
        setUser(meRes.user);
        setIsPro(meRes.isPro);
        setDailyFreeLeft(meRes.dailyFreeLeft);
        setPaymentsMode(meRes.paymentsMode);
        setLedger(meRes.ledger);
        return;
      }

      // 세션 토큰이 있으면 /api/me + /api/missions + /api/clips 를 첫 턴부터 동시 병렬 호출
      const mePromise = api<MePayload>('/api/me');
      const missionsPromise = api<{ missions: OneTakeMission[] }>('/api/missions').catch(() => null);
      const clipsPromise = api<{ clips: ActionClip[] }>('/api/clips').catch(() => null);

      const [meRes, mRes] = await Promise.all([mePromise, missionsPromise]);
      if (!meRes.user) {
        setUser(null);
        setIsPro(meRes.isPro);
        setDailyFreeLeft(meRes.dailyFreeLeft);
        setPaymentsMode(meRes.paymentsMode);
        setLedger(meRes.ledger);
        return;
      }

      if (mRes) setMissions(mRes.missions);
      setUser(meRes.user);
      setIsPro(meRes.isPro);
      setDailyFreeLeft(meRes.dailyFreeLeft);
      setPaymentsMode(meRes.paymentsMode);
      setLedger(meRes.ledger);
      // 홈 화면(챌린지)이 준비되는 즉시 스플래시 해제
      setBooting(false);

      // 클립 피드와 마켓 데이터는 홈 화면을 막지 않고 백그라운드로 즉시 반영
      void clipsPromise.then((cRes) => {
        if (cRes) setClips(cRes.clips);
      });
      void loadSoloHost(datasetCategory);
    } catch {
      /* best-effort */
    } finally {
      setBooting(false);
    }
  }, [datasetCategory, loadSoloHost]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem('ot_locale') as Locale | null;
      if (saved && SUPPORTED_LOCALES.some((l) => l.code === saved)) {
        setLocale(saved);
      } else if (navigator.language.startsWith('ko')) {
        setLocale('ko');
      } else if (navigator.language.startsWith('id')) {
        setLocale('id');
      } else if (navigator.language.startsWith('vi')) {
        setLocale('vi');
      } else if (navigator.language.startsWith('es')) {
        setLocale('es');
      } else if (navigator.language.startsWith('zh')) {
        setLocale('zh');
      } else if (navigator.language.startsWith('ja')) {
        setLocale('ja');
      }
    }
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const hasOverlay = Boolean(
      confirmDeleteClip || commentsClipId || infoModal || activeFeedClipId || myRoomOpen || activeMission,
    );
    if (hasOverlay && !window.history.state?.otOverlay) {
      window.history.pushState({ otOverlay: true }, '');
    } else if (!hasOverlay && tab !== 'feed' && !window.history.state?.otTab) {
      window.history.pushState({ otTab: true }, '');
    }
  }, [confirmDeleteClip, commentsClipId, infoModal, activeFeedClipId, myRoomOpen, activeMission, tab]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPopState = () => {
      if (confirmDeleteClip) {
        setConfirmDeleteClip(null);
        return;
      }
      if (commentsClipId) {
        setCommentsClipId(null);
        return;
      }
      if (infoModal) {
        setInfoModal(null);
        return;
      }
      if (activeFeedClipId) {
        setActiveFeedClipId(null);
        return;
      }
      if (myRoomOpen) {
        setMyRoomOpen(false);
        return;
      }
      if (activeMission) {
        setActiveMission(null);
        return;
      }
      if (tab !== 'feed') {
        setTab('feed');
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [confirmDeleteClip, commentsClipId, infoModal, activeFeedClipId, myRoomOpen, activeMission, tab]);

  const changeLocale = (next: Locale) => {
    setLocale(next);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('ot_locale', next);
    }
  };

  /** Pi 로그인 (데모는 로컬 개발에서 명시적으로 켰을 때만) */
  const handleSignIn = async (useDemo = false) => {
    setBusyAuth(true);
    try {
      const res = useDemo && DEMO_MODE_ALLOWED ? await signInDemo('pioneer_demo') : await signInWithPi();
      setUser(res.user);
      await loadAll();
    } catch (err) {
      showToast((err as Error).message);
    } finally {
      setBusyAuth(false);
    }
  };

  const handleSignOut = () => {
    setAuthToken(null);
    setUser(null);
    setIsPro(false);
    setLedger([]);
  };

  useEffect(() => {
    if (!selectedVideoFile) {
      setPreviewVideoUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedVideoFile);
    setPreviewVideoUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [selectedVideoFile]);

  const stopInAppCamera = useCallback(() => {
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    setCountdownSec(null);
    if (recTimerRef.current) {
      clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        /* ignore */
      }
    }
    recorderRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    setRecording(false);
    setCamOpen(false);
    setRecSec(0);
  }, []);

  const closeCaptureModal = () => {
    stopInAppCamera();
    setActiveMission(null);
    setSubmitError(null);
    setSubmitStage('idle');
  };

  const startInAppCamera = async (
    targetFacing: 'environment' | 'user' = facing,
    targetMute: boolean = muteAudio,
  ) => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      showToast('Camera unavailable in this browser. Pick a recorded video below.');
      return;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: targetFacing }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: !targetMute,
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: targetFacing }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
      }
      streamRef.current = stream;
      setFacing(targetFacing);
      setViewpoint(targetFacing === 'user' ? 'egocentric_hand' : 'static_third_person');
      setMuteAudio(targetMute);
      setCamOpen(true);
      setTimeout(() => {
        if (liveVideoRef.current) {
          liveVideoRef.current.srcObject = stream;
          void liveVideoRef.current.play().catch(() => {});
        }
      }, 60);
    } catch {
      showToast('Camera permission blocked. Record with phone camera, then choose video below.');
    }
  };

  const startRecordingNow = () => {
    if (!streamRef.current) return;
    const chunks: BlobPart[] = [];
    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
      ? 'video/webm;codecs=vp8'
      : MediaRecorder.isTypeSupported('video/mp4')
        ? 'video/mp4'
        : '';
    const mrOpts: MediaRecorderOptions = {
      ...(mime ? { mimeType: mime } : {}),
      videoBitsPerSecond: 1_200_000,
      audioBitsPerSecond: 96_000,
    };
    let mr: MediaRecorder;
    try {
      mr = new MediaRecorder(streamRef.current, mrOpts);
    } catch {
      mr = mime ? new MediaRecorder(streamRef.current, { mimeType: mime }) : new MediaRecorder(streamRef.current);
    }
    recorderRef.current = mr;
    mr.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data);
    };
    const startedAt = Date.now();
    mr.onstop = async () => {
      if (recTimerRef.current) {
        clearInterval(recTimerRef.current);
        recTimerRef.current = null;
      }
      const elapsedSec = Math.round(((Date.now() - startedAt) / 1000) * 10) / 10;
      const blob = new Blob(chunks, { type: mr.mimeType || 'video/webm' });
      const ext = (mr.mimeType || '').includes('mp4') ? 'mp4' : 'webm';
      const file = new File([blob], `onetake-${Date.now()}.${ext}`, { type: blob.type });
      stopInAppCamera();
      try {
        const info = await inspectLocalVideo(file, elapsedSec);
        setDurationSec(info.durationSec);
        setThumbUrl(info.thumbnailDataUrl);
        setFrameSamples(info.frameSamples);
        setVideoMetrics(info.metrics);
        setVideoSelectedName(file.name);
        setSelectedVideoFile(file);
      } catch (err) {
        const code = (err as Error).message;
        showToast(code === 'FILE_TOO_LARGE' ? t.errFileSize : t.errDuration);
      }
    };
    setRecSec(0);
    setRecording(true);
    mr.start(250);
    recTimerRef.current = setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedAt) / 1000);
      setRecSec(elapsed);
      // 핸즈프리 권장 최대 길이(15초) 도달 시 자동 정지 (중간 정지 가능)
      if (elapsed >= CLIP_RULES.RECOMMENDED_MAX_SEC && mr.state === 'recording') {
        mr.stop();
      }
    }, 250);
  };

  const toggleRecording = () => {
    if (!streamRef.current) return;
    if (recording && recorderRef.current) {
      recorderRef.current.stop();
      return;
    }
    if (countdownSec !== null) {
      if (countdownTimerRef.current) {
        clearInterval(countdownTimerRef.current);
        countdownTimerRef.current = null;
      }
      setCountdownSec(null);
      return;
    }
    if (timerSec === 0) {
      startRecordingNow();
      return;
    }
    let left: number = timerSec;
    setCountdownSec(left);
    countdownTimerRef.current = setInterval(() => {
      left -= 1;
      if (left <= 0) {
        if (countdownTimerRef.current) {
          clearInterval(countdownTimerRef.current);
          countdownTimerRef.current = null;
        }
        setCountdownSec(null);
        startRecordingNow();
      } else {
        setCountdownSec(left);
      }
    }, 1000);
  };

  const openMissionCapture = (mission: OneTakeMission) => {
    stopInAppCamera();
    setActiveMission(mission);
    setClipTitle(mission.id === 'm-desk-reset' ? '' : pickLocalized(mission.title, locale));
    setViewpoint(mission.viewpoint);
    setFacing(mission.viewpoint === 'egocentric_hand' ? 'user' : 'environment');
    setMuteAudio(false);
    setDurationSec(mission.durationHintSec);
    setThumbUrl(null);
    setFrameSamples([]);
    setVideoMetrics(null);
    setVideoSelectedName(null);
    setSelectedVideoFile(null);
    setLatestClip(null);
  };

  const handleVideoPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const info = await inspectLocalVideo(file);
      setDurationSec(info.durationSec);
      setThumbUrl(info.thumbnailDataUrl);
      setFrameSamples(info.frameSamples);
      setVideoMetrics(info.metrics);
      setVideoSelectedName(file.name);
      setSelectedVideoFile(file);
    } catch (err) {
      const code = (err as Error).message;
      if (code === 'FILE_TOO_LARGE') showToast(t.errFileSize);
      else showToast(t.errDuration);
    }
  };

  const handleUseSampleClip = () => {
    setDurationSec(activeMission?.durationHintSec ?? 8.5);
    setThumbUrl(null);
    setFrameSamples([]);
    setVideoMetrics(null);
    setSelectedVideoFile(null);
    setVideoSelectedName('sample_onetake_10s.mp4');
  };

  const handleSubmitClip = async () => {
    if (!activeMission || !user) return;
    if (activeMission.id === 'm-desk-reset' && clipTitle.trim().length < 2) {
      setSubmitError(u.errClipTitle);
      showToast(u.errClipTitle);
      return;
    }
    if (!consentChecked) {
      showToast(t.errConsent);
      return;
    }
    const needsContestPay =
      activeMission.id === CONTEST.ID && !ledger.some((e) => e.memo.startsWith(`contest:${CONTEST.ID}:`));
    setAnalyzing(true);
    setSubmitError(null);
    setSubmitStage(needsContestPay ? 'paying' : selectedVideoFile ? 'uploading' : 'analyzing');
    try {
      if (needsContestPay) {
        await executeU2APayment({
          amount: CONTEST.ENTRY_FEE_PI,
          memo: `OneTake Contest (${activeMission.id})`,
          metadata: { kind: 'contest_entry', contestId: activeMission.id, entryFeePi: CONTEST.ENTRY_FEE_PI },
          paymentsMode,
          authMode: user.mode,
        });
      }
      setSubmitStage(selectedVideoFile ? 'uploading' : 'analyzing');
      let storageKey: string | null = null;
      if (selectedVideoFile) {
        const target = await api<{ mode: 'supabase' | 'local'; uploadUrl: string; storageKey: string }>(
          '/api/clips/upload-url',
          {
            method: 'POST',
            body: JSON.stringify({
              contentType: selectedVideoFile.type || 'video/mp4',
              sizeBytes: selectedVideoFile.size,
            }),
          },
        );
        const token = getAuthToken();
        const putRes = await fetch(target.uploadUrl, {
          method: 'PUT',
          headers: {
            'Content-Type': selectedVideoFile.type || 'video/mp4',
            ...(target.mode === 'local' && token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: selectedVideoFile,
        });
        if (!putRes.ok) throw new Error('Video upload failed.');
        storageKey = target.storageKey;
      }

      setSubmitStage('analyzing');
      const res = await api<{ clip: ActionClip; user: OneTakeUser; passedGate: boolean; pendingRewardAp: number }>(
        '/api/clips',
        {
          method: 'POST',
          body: JSON.stringify({
            missionId: activeMission.id,
            customTitle: clipTitle.trim().length >= 2 ? clipTitle.trim() : undefined,
            viewpoint,
            durationSec,
            locale,
            storageKey,
            thumbnailUrl: thumbUrl,
            frameSamples,
            metrics: videoMetrics,
            consentRobotTraining: true,
          }),
        },
      );
      setLatestClip(res.clip);
      setUser(res.user);
      showToast(
        res.passedGate ? t.clipPendingReward.replace('{ap}', String(res.pendingRewardAp)) : t.statusRejected,
      );
      await loadAll();
    } catch (err) {
      const msg = (err as Error).message;
      setSubmitError(msg);
      showToast(msg);
    } finally {
      setAnalyzing(false);
      setSubmitStage('idle');
    }
  };

  const handleVote = async (clipId: string, decision: 'pass' | 'reject') => {
    if (!user) {
      showToast(t.needSignIn);
      return;
    }
    try {
      const res = await api<{ clip: ActionClip; user: OneTakeUser }>(`/api/clips/${clipId}/vote`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      setUser(res.user);
      showToast(t.alreadyVoted);
      await loadAll();
    } catch (err) {
      showToast((err as Error).message);
    }
  };

  const handleReportClip = async (clipId: string) => {
    if (!user) return;
    try {
      await api(`/api/clips/${clipId}/report`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'adult_nsfw' }),
      });
      showToast(t.reportedQuarantined);
      await loadAll();
    } catch (err) {
      showToast((err as Error).message);
    }
  };

  const handlePostComment = async (clipId: string, rawText: string) => {
    if (!user) {
      showToast(t.needSignIn);
      return;
    }
    const text = rawText.trim();
    if (!text) return;
    setBusyComment(true);
    try {
      const res = await api<{ comments: ActionClip['comments'] }>(`/api/clips/${clipId}/comments`, {
        method: 'POST',
        body: JSON.stringify({ text }),
      });
      setClips((prev) =>
        prev.map((item) => (item.id === clipId ? { ...item, comments: res.comments ?? [] } : item)),
      );
      setCommentInput('');
    } catch (err) {
      showToast((err as Error).message);
    } finally {
      setBusyComment(false);
    }
  };

  const handleDeleteComment = async (clipId: string, commentId: string) => {
    if (!user) return;
    try {
      const res = await api<{ comments: ActionClip['comments'] }>(
        `/api/clips/${clipId}/comments?commentId=${encodeURIComponent(commentId)}`,
        { method: 'DELETE' },
      );
      setClips((prev) =>
        prev.map((item) => (item.id === clipId ? { ...item, comments: res.comments ?? [] } : item)),
      );
    } catch (err) {
      showToast((err as Error).message);
    }
  };

  const handleDeleteClip = async (clipId: string) => {
    if (!user) return;
    const snapshot = clips;
    setDeletingClipId(clipId);
    setClips((prev) => prev.filter((item) => item.id !== clipId));
    try {
      await api(`/api/clips/${clipId}`, { method: 'DELETE' });
      showToast(locale === 'ko' ? '영상을 삭제했습니다.' : 'Clip deleted.');
      void loadAll();
    } catch (err) {
      setClips(snapshot);
      showToast((err as Error).message);
    } finally {
      setDeletingClipId(null);
    }
  };

  const buildChallengeShareText = (c: ActionClip, title: string) =>
    locale === 'ko'
      ? `「${title}」 무편집 원테이크 AI ${c.aiQualityScore}점 성공! 🎬 너도 10초 안에 한 번에 성공할 수 있어?`
      : `Scored ${c.aiQualityScore} on "${title}" in ONE uncut take! 🎬 Can you beat it in 10s?`;

  const handleTryThisClip = (c: ActionClip, title: string) => {
    const matched =
      missions.find((m) => m.id === c.missionId) ??
      missions.find((m) => m.id === 'm-desk-reset') ??
      missions[0];
    if (!matched) return;
    setActiveFeedClipId(null);
    setCommentsClipId(null);
    openMissionCapture(matched);
    if (title.trim().length >= 2) {
      setClipTitle(title.trim());
    }
  };

  const handleShareLink = async (title: string, text: string) => {
    const shareUrl = typeof window !== 'undefined' ? window.location.origin : 'https://onetake2065.pinet.com';
    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({ title, text, url: shareUrl });
        return;
      }
    } catch {
      /* user cancelled or fallback to clipboard */
    }
    try {
      await navigator.clipboard?.writeText(`${text}\n${shareUrl}`);
      showToast(u.shareCopied);
    } catch {
      showToast(shareUrl);
    }
  };

  const handleBuyProPass = async () => {
    if (!user) return;
    setBusyPay(true);
    try {
      await executeU2APayment({
        amount: PASS.PRICE_PI,
        memo: 'OneTake Pro Pass (30 days)',
        metadata: PRO_PASS_META,
        paymentsMode,
        authMode: user.mode,
      });
      showToast('Pro Pass Activated (30d)!');
      await loadAll();
    } catch (err) {
      showToast((err as Error).message);
    } finally {
      setBusyPay(false);
    }
  };

  const handleBuyDatasetPack = async (packId: DatasetPackId = 'om1_verified_all', pricePi = DATASET_PACK.PRICE_PI) => {
    if (!user) return;
    setBusyPay(true);
    try {
      await executeU2APayment({
        amount: pricePi,
        memo: `OneTake Dataset (${packId})`,
        metadata: { kind: 'dataset_pack', packId, pricePi },
        paymentsMode,
        authMode: user.mode,
      });
      showToast(t.datasetUnlocked);
      await loadAll();
    } catch (err) {
      showToast((err as Error).message);
    } finally {
      setBusyPay(false);
    }
  };

  const handleEnterContest = async (contestMission: OneTakeMission) => {
    if (!user) return;
    setBusyPay(true);
    try {
      await executeU2APayment({
        amount: CONTEST.ENTRY_FEE_PI,
        memo: `OneTake Contest (${contestMission.id})`,
        metadata: { kind: 'contest_entry', contestId: contestMission.id, entryFeePi: CONTEST.ENTRY_FEE_PI },
        paymentsMode,
        authMode: user.mode,
      });
      showToast(locale === 'ko' ? '대회 참가권 결제 완료! 지금 촬영하세요.' : 'Contest entry unlocked!');
      await loadAll();
      openMissionCapture(contestMission);
    } catch (err) {
      showToast((err as Error).message);
    } finally {
      setBusyPay(false);
    }
  };

  const handleBuySingleClip = async (clipId: string) => {
    if (!user) return;
    setBusyPay(true);
    try {
      await executeU2APayment({
        amount: DATASET_PACK.SINGLE_CLIP_PRICE_PI,
        memo: `OneTake Single Clip (${clipId})`,
        metadata: { kind: 'single_clip', clipId, pricePi: DATASET_PACK.SINGLE_CLIP_PRICE_PI },
        paymentsMode,
        authMode: user.mode,
      });
      showToast(t.datasetUnlocked);
      await loadAll();
    } catch (err) {
      showToast((err as Error).message);
    } finally {
      setBusyPay(false);
    }
  };

  const handleSaveOwnClip = async (clip: ActionClip, cleanTitle: string) => {
    if (!clip.videoUrl || savingClipId) return;
    setSavingClipId(clip.id);
    try {
      const token = getAuthToken();
      const dlUrl = `${clip.videoUrl}?download=1${token ? `&token=${encodeURIComponent(token)}` : ''}`;
      const res = await fetch(dlUrl, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error(locale === 'ko' ? '영상 다운로드에 실패했습니다.' : 'Failed to download video.');
      const blob = await res.blob();
      const isWebm = blob.type.includes('webm') || (clip.storageKey ?? '').endsWith('.webm');
      const ext = isWebm ? 'webm' : 'mp4';
      const safeName = `onetake-${clip.id.slice(0, 8)}.${ext}`;
      const file = new File([blob], safeName, { type: blob.type || (isWebm ? 'video/webm' : 'video/mp4') });

      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({
            files: [file],
            title: cleanTitle || 'OneTake',
            text:
              locale === 'ko'
                ? `🎬 ${cleanTitle} — OneTake 원테이크 챌린지\nhttps://onetake0714.pinet.com`
                : `🎬 ${cleanTitle} — Made with OneTake\nhttps://onetake0714.pinet.com`,
          });
          return;
        } catch (shareErr) {
          if ((shareErr as Error)?.name === 'AbortError') return;
        }
      }

      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = safeName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
      showToast(locale === 'ko' ? '내 영상을 저장했습니다.' : 'Video saved to device.');
    } catch (err) {
      showToast((err as Error).message || (locale === 'ko' ? '저장에 실패했습니다.' : 'Save failed.'));
    } finally {
      setSavingClipId(null);
    }
  };

  const handleDownloadJsonl = async (category: DatasetCategory = datasetCategory, clipId?: string, missionId?: string) => {
    try {
      const token = getAuthToken();
      const qs = new URLSearchParams({ format: 'jsonl', category });
      if (clipId) qs.set('clipId', clipId);
      if (missionId) qs.set('missionId', missionId);
      const res = await fetch(`/api/solohost/export?${qs.toString()}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = missionId
        ? `onetake-bounty-${missionId.slice(0, 8)}-om1.jsonl`
        : clipId
          ? `onetake-${clipId}-om1.jsonl`
          : soloHostData?.unlocked
            ? `onetake-${category}-om1.jsonl`
            : 'onetake-sample-om1.jsonl';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      showToast((err as Error).message);
    }
  };

  const handleLaunchBounty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !bountyTitle.trim() || !bountyInstr.trim()) return;
    setBusyPay(true);
    try {
      await executeU2APayment({
        amount: bountyPi,
        memo: `OneTake Bounty: ${bountyTitle.slice(0, 40)}`,
        metadata: {
          kind: 'custom_mission',
          missionTitle: bountyTitle.trim(),
          missionInstruction: bountyInstr.trim(),
          viewpoint: bountyVp,
          bountyPi,
        },
        paymentsMode,
        authMode: user.mode,
      });
      setBountyTitle('');
      setBountyInstr('');
      showToast('Custom Bounty Live!');
      setTab('missions');
      await loadAll();
    } catch (err) {
      showToast((err as Error).message);
    } finally {
      setBusyPay(false);
    }
  };

  const filteredMissions = useMemo(
    () => (missionFilter === 'all' ? missions : missions.filter((m) => m.kind === missionFilter)),
    [missions, missionFilter],
  );

  useEffect(() => {
    setFeedVisibleCount(9);
  }, [feedFilter, feedSort, feedSearch, feedCategory]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const savedPin = window.localStorage.getItem('onetake_pinned_clip');
    if (savedPin) setPinnedClipId(savedPin);
    const params = new URLSearchParams(window.location.search);
    const uParam = params.get('u')?.trim();
    if (uParam) {
      setFeedSearch(uParam.startsWith('@') ? uParam : `@${uParam}`);
      setTab('feed');
    }
  }, []);

  const togglePinClip = (clipId: string) => {
    const next = pinnedClipId === clipId ? null : clipId;
    setPinnedClipId(next);
    if (typeof window !== 'undefined') {
      if (next) window.localStorage.setItem('onetake_pinned_clip', next);
      else window.localStorage.removeItem('onetake_pinned_clip');
    }
    showToast(
      next
        ? locale === 'ko'
          ? '대표 시그니처 영상으로 고정했습니다.'
          : 'Pinned as your Signature Clip.'
        : locale === 'ko'
          ? '대표 고정을 해제했습니다.'
          : 'Unpinned clip.',
    );
  };

  const handleShareMyRoom = async () => {
    if (!user) return;
    const url =
      typeof window !== 'undefined'
        ? `${window.location.origin}/?u=${encodeURIComponent(user.username)}`
        : `https://onetake2065.pinet.com/?u=${encodeURIComponent(user.username)}`;
    const text =
      locale === 'ko'
        ? `내 원테이크 방(@${user.username})에서 시그니처 액션을 구경해 보세요! ${url}`
        : `Check out my OneTake Room (@${user.username})! ${url}`;
    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({ title: `OneTake @${user.username}`, text, url });
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(url);
        showToast(locale === 'ko' ? '내 방 링크를 복사했습니다!' : 'Room link copied!');
        return;
      }
    } catch {
      /* cancelled */
    }
    showToast(url);
  };

  const isOwnClip = (c: ActionClip) =>
    Boolean(
      user &&
        (c.uid === user.uid ||
          (Boolean(c.username) &&
            Boolean(user.username) &&
            c.username.toLowerCase() === user.username.toLowerCase())),
    );

  const filteredClips = useMemo(() => {
    const uid = user?.uid ?? '';
    const uname = (user?.username ?? '').toLowerCase();
    const isMineClip = (c: ActionClip) =>
      Boolean(uid && c.uid === uid) || Boolean(uname && c.username?.toLowerCase() === uname);
    // AI·합의 반려(rejected) 영상은 공개 피드에서 제외 (본인 영상은 최신순에서만 확인·삭제 가능)
    const playable = clips.filter(
      (c) => Boolean(c.videoUrl) && (c.status !== 'rejected' || (feedSort === 'latest' && feedFilter === 'all' && isMineClip(c))),
    );
    let base = feedFilter === 'all' ? playable : playable.filter((c) => c.status === feedFilter);

    // 카테고리 필터
    if (feedCategory !== 'all') {
      base = base.filter((c) => {
        const title = c.missionTitle || '';
        const matched = missions.find((m) => m.id === c.missionId);
        if (feedCategory === 'contest') {
          return c.missionId === CONTEST.ID || /moonwalk|문워크|contest|콘테스트/i.test(title);
        }
        if (feedCategory === 'bounty') {
          return (
            matched?.kind === 'robot_edge' ||
            matched?.kind === 'custom_bounty' ||
            /solohost|의뢰|bounty/i.test(title)
          );
        }
        if (feedCategory === 'hand') {
          return /펜|pen|물병|bottle|손|hand|flip|spin|돌리기|세우기/i.test(title);
        }
        if (feedCategory === 'daily') {
          return /커피|coffee|뚜껑|cup|컵|쟁반|tray|그릇|정리|요리|일상|daily|open/i.test(title);
        }
        if (feedCategory === 'wellness') {
          return /wrist|손목|stretch|스트레칭|웰니스|wellness|mobility|운동|체조|재활/i.test(title);
        }
        return true;
      });
    }

    // 검색어 필터 (제목 · @아이디)
    const q = feedSearch.trim().toLowerCase();
    if (q) {
      const qNoAt = q.startsWith('@') ? q.slice(1) : q;
      base = base.filter(
        (c) =>
          (c.missionTitle || '').toLowerCase().includes(q) ||
          (c.username || '').toLowerCase().includes(qNoAt) ||
          `@${(c.username || '').toLowerCase()}`.includes(q),
      );
    }

    const isFeaturedSpotlight = (c: ActionClip) =>
      feedFilter === 'all' &&
      feedCategory === 'all' &&
      !q &&
      /물병\s*던져\s*세우기|bottle\s*flip/i.test(c.missionTitle || '');

    if (feedSort === 'popular') {
      return [...base].sort(
        (a, b) =>
          Number(isFeaturedSpotlight(b)) - Number(isFeaturedSpotlight(a)) ||
          b.passVotes - a.passVotes ||
          b.aiQualityScore - a.aiQualityScore ||
          b.createdAt.localeCompare(a.createdAt),
      );
    }
    if (feedFilter === 'pending') {
      const canVote = (c: ActionClip) => c.status === 'pending' && Boolean(uid) && !isMineClip(c) && !c.votedBy[uid];
      const isPlusClip = (c: ActionClip) => c.status === 'pending' && (c.rewardAp ?? 100) >= 120;
      return [...base].sort(
        (a, b) =>
          Number(canVote(b)) - Number(canVote(a)) ||
          Number(isPlusClip(b)) - Number(isPlusClip(a)) ||
          b.createdAt.localeCompare(a.createdAt),
      );
    }
    return [...base].sort(
      (a, b) =>
        Number(isFeaturedSpotlight(b)) - Number(isFeaturedSpotlight(a)) ||
        b.createdAt.localeCompare(a.createdAt),
    );
  }, [clips, missions, feedFilter, feedSort, feedCategory, feedSearch, user?.uid, user?.username]);

  const myClips = useMemo(() => {
    if (!user) return [];
    const uname = (user.username || '').toLowerCase();
    const mine = clips.filter(
      (c) =>
        (c.uid === user.uid || (Boolean(uname) && c.username?.toLowerCase() === uname)) &&
        Boolean(c.videoUrl),
    );
    const byStatus = myRoomFilter === 'all' ? mine : mine.filter((c) => c.status === myRoomFilter);
    return [...byStatus].sort(
      (a, b) => Number(b.id === pinnedClipId) - Number(a.id === pinnedClipId) || b.createdAt.localeCompare(a.createdAt),
    );
  }, [clips, user, myRoomFilter, pinnedClipId]);

  const myTotalVotes = useMemo(() => {
    if (!user) return 0;
    const uname = (user.username || '').toLowerCase();
    return clips
      .filter((c) => c.uid === user.uid || (Boolean(uname) && c.username?.toLowerCase() === uname))
      .reduce((acc, c) => acc + c.passVotes, 0);
  }, [clips, user]);

  const formatCountryBadge = (c: ActionClip) => {
    const raw = (c.countryCode || '').trim().toUpperCase();
    const inferred = /^[A-Z]{2}$/.test(raw)
      ? raw
      : /[가-힣]/.test(c.missionTitle || '')
        ? 'KR'
        : '';
    if (!inferred) {
      return locale === 'ko' ? '🌍 글로벌' : '🌍 Global';
    }
    const flag = inferred
      .split('')
      .map((ch) => String.fromCodePoint(127397 + ch.charCodeAt(0)))
      .join('');
    const koNames: Record<string, string> = {
      KR: '한국',
      US: '미국',
      VN: '베트남',
      ID: '인니',
      PH: '필리핀',
      JP: '일본',
      CN: '중국',
      TW: '대만',
      ES: '스페인',
      NG: '나이지리아',
      IN: '인도',
      PK: '파키스탄',
      BD: '방글라',
      GB: '영국',
      BR: '브라질',
      TH: '태국',
      MY: '말레이',
      SG: '싱가포르',
      AE: 'UAE',
      SA: '사우디',
      DE: '독일',
      FR: '프랑스',
      CA: '캐나다',
      AU: '호주',
      MX: '멕시코',
      TR: '튀르키예',
      EG: '이집트',
    };
    const label = locale === 'ko' ? (koNames[inferred] ?? inferred) : inferred;
    return `${flag} ${label}`;
  };

  const getLocalizedClipText = (c: ActionClip) => {
    const matchedMission = missions.find((m) => m.id === c.missionId);
    const legacyTitles = [
      '책상 위 물건 3개 제자리에 정리하기',
      '아침 물병 뚜껑 열고 한 컵 따르기',
      '🎯 10초 물병 던져 세우기 & 한 컵 따르기 챌린지',
      '🎯 10s Bottle Flip or Water Pour Challenge',
    ];
    const isSeedOrLegacy =
      legacyTitles.includes(c.missionTitle) ||
      (matchedMission &&
        typeof matchedMission.title !== 'string' &&
        Object.values(matchedMission.title).includes(c.missionTitle));
    const bilingualTitleMap: Array<[RegExp, string, string]> = [
      [/rotate\s*(your\s*)?wrists?/i, '손목 돌리기', 'Rotate Your Wrists'],
      [/한국\s*믹스커피\s*만들기/i, '한국 믹스커피 만들기', 'Making Korean Mix Coffee'],
      [/플라스틱\s*그릇\s*뚜껑\s*열기/i, '플라스틱 그릇 뚜껑 열기', 'Opening a Plastic Bowl Lid'],
      [/한\s*손으로\s*펜\s*돌리기/i, '한 손으로 펜 돌리기', 'One-Hand Pen Spinning'],
      [/물병\s*던져\s*세우기|bottle\s*flip/i, '물병 던져 세우기 챌린지', 'Bottle Flip Challenge'],
      [/문워크|moonwalk/i, '제1회 원샷 문워크 콘테스트', '1st OneTake Moonwalk Contest'],
    ];
    const matchedBilingual = bilingualTitleMap.find(([re]) => re.test(c.missionTitle || ''));
    const hasKorean = /[가-힣]/.test(c.missionTitle || '');
    const isMismatchedLang = (locale === 'ko' && !hasKorean) || (locale !== 'ko' && hasKorean);
    const isCustomLabel = Boolean(c.missionTitle) && !isSeedOrLegacy && !isMismatchedLang;
    const rawDisplayTitle = matchedBilingual
      ? locale === 'ko'
        ? matchedBilingual[1]
        : matchedBilingual[2]
      : isCustomLabel
        ? c.missionTitle
        : matchedMission
          ? pickLocalized(matchedMission.title, locale)
          : c.missionTitle;
    const displayTitle = rawDisplayTitle.replace(/^[\p{Extended_Pictographic}\uFE0F\u200D\s]+/u, '').trim() || rawDisplayTitle;
    const displayTip =
      locale !== 'ko' && /[가-힣]/.test(c.coachingTip)
        ? 'Steady uncut OneTake with clear motion & lighting.'
        : locale === 'ko' && !/[가-힣]/.test(c.coachingTip)
          ? /shake/i.test(c.coachingTip)
            ? '프레임 간 카메라 흔들림이 감지되었습니다. 고정 거치 시 폰을 완전히 세워두고 촬영해 주세요.'
            : /overexpos|glare|bright/i.test(c.coachingTip)
              ? '중간 구간이 너무 밝게 날아가 윤곽이 흐려졌습니다. 역광이나 빛 반사를 피해 다시 찍어보세요.'
              : /dark/i.test(c.coachingTip)
                ? '화면이 전반적으로 어둡습니다. 조명을 켜고 동작이 선명히 보이게 촬영해 주세요.'
                : '5개 구간 모두 노출과 구도가 안정적입니다. 시작·종료 1초 정지를 유지하면 더욱 좋습니다.'
          : c.coachingTip;
    return { displayTitle, displayTip };
  };

  const activeFeedIndex = useMemo(
    () => (activeFeedClipId ? filteredClips.findIndex((c) => c.id === activeFeedClipId) : -1),
    [filteredClips, activeFeedClipId],
  );
  const activeFeedClip = activeFeedIndex >= 0 ? filteredClips[activeFeedIndex] : null;

  const soloHostApiUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/api/solohost/export?format=jsonl` : '/api/solohost/export?format=jsonl';

  const infoModalEl = infoModal ? (
    <div className="fixed inset-0 z-[65] flex items-end justify-center bg-slate-900/50 backdrop-blur-sm">
      <div className="max-h-[88vh] w-full max-w-md overflow-y-auto rounded-t-3xl border-t border-slate-200 bg-white p-5 pb-8 text-[#0F172A] shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h3 className="text-lg font-extrabold text-[#0F172A]">
            {infoModal === 'rewards'
              ? locale === 'ko'
                ? 'OneTake 보상 기준 안내'
                : 'OneTake Rewards Guide'
              : infoModal === 'privacy'
                ? t.privacyLink
                : t.termsLink}
          </h3>
          <button
            type="button"
            onClick={() => setInfoModal(null)}
            className="rounded-none border border-slate-200 bg-slate-50 p-2 text-slate-600 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {infoModal === 'rewards' && (
          <div className="mt-4 space-y-3 text-sm leading-relaxed text-slate-700">
            {locale === 'ko' ? (
              <>
                <p>
                  OneTake는 <strong>100 TK ≈ 1 Pi</strong>를 기준 목표로 삼으며, 실제 정산은 매주 상금 풀(Pi)을
                  참여자들의 TK 비율대로 나누어 지급합니다.
                </p>
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs space-y-1">
                  <p>• <strong>합의 통과 기준</strong>: <strong>AI 품질 70점+</strong> 통과 후 <strong>이웃 5명 합의(5표)</strong> 달성 시 확정</p>
                  <p>• <strong>자유·일상 챌린지 (AI 70점+)</strong>: <strong>100 TK</strong> (이웃 5명 합의 시 · 무료 일 3회 / 플러스 일 10회)</p>
                  <p>• <strong>액션 챌린지·Pi 의뢰 (AI 82점+)</strong>: <strong>130 TK</strong> (고품질 기준 통과 & 5명 합의 시 +30% 차등 우대)</p>
                  <p>• <strong>이웃 검수 일치</strong>: <strong>+5 TK</strong> (절반 이상 시청 후 5명 최종 합의와 일치 시 · 무료 일 10건 / 플러스 일 40건)</p>
                  <p>• <strong>OneTake 플러스 (3 Pi/30일)</strong>: 합의 통과 시 보상 <strong>+20% (120 / 156 TK)</strong> + 검수 대기 우선 노출</p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1">
                  <p className="font-bold text-[#0F172A]">계산 예시 (상금 풀 60 Pi · 전체 60,000 TK)</p>
                  <p>• 내 활동점수 6,000 TK → 전체 지분 10% → <strong>6.0 Pi 정산</strong></p>
                  <p>• 매주 월요일 일괄 정산 (0.1 Pi 미만은 다음 주로 자동 이월)</p>
                </div>
              </>
            ) : (
              <>
                <p>
                  OneTake targets <strong>100 TK ≈ 1 Pi</strong> as a reference baseline. Weekly payouts distribute the
                  reward pool (Pi) proportionally by each pioneer&apos;s TK share.
                </p>
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs space-y-1">
                  <p>
                    • <strong>Consensus Rule</strong>:{' '}
                    {locale === 'id'
                      ? 'Skor AI 70+ & konsensus 5 Pioneer (5 suara) untuk lulus dan mendapat TK'
                      : locale === 'vi'
                        ? 'AI 70+ điểm & đồng thuận 5 Pioneer (5 phiếu) để duyệt và nhận TK'
                        : locale === 'es'
                          ? 'Puntaje IA 70+ y consenso de 5 Pioneers (5 votos) para aprobar y ganar TK'
                          : locale === 'zh'
                            ? '通过 AI 70分+ 并达成 5人共识（5票）后发放 TK 奖励'
                            : locale === 'ja'
                              ? 'AI 70点以上＆5人合意（5票）達成で承認・TK付与'
                              : 'AI quality score 70+ & 5-peer consensus (5 votes) required to verify'}
                  </p>
                  <p>• <strong>Free / Daily Clip (AI 70+)</strong>: <strong>100 TK</strong> (upon 5-peer consensus · Free 3/day · Plus 10/day)</p>
                  <p>• <strong>Skill Challenge / Pi Bounty (AI 82+)</strong>: <strong>130 TK</strong> (+30% Pro Quality bonus upon 5-peer consensus)</p>
                  <p>• <strong>Accurate Peer Review</strong>: <strong>+5 TK</strong> (watch 50%+ & match 5-peer consensus · Free 10/day · Plus 40/day)</p>
                  <p>• <strong>Plus Pass (3 Pi/30d)</strong>: <strong>+20% bonus (120 / 156 TK)</strong> on verified clips + priority review queue</p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1">
                  <p className="font-bold text-[#0F172A]">Example (60 Pi Pool · 60,000 Total TK)</p>
                  <p>• Your 6,000 TK = 10% share → <strong>6.0 Pi payout</strong></p>
                  <p>• Paid every Monday (balances below 0.1 Pi roll over automatically)</p>
                </div>
              </>
            )}
          </div>
        )}

        {infoModal === 'privacy' && (
          <div className="mt-4 space-y-3 text-sm leading-relaxed text-slate-700">
            {locale === 'ko' ? (
              <>
                <p>
                  OneTake는 <strong>Privacy-by-Design</strong> 원칙에 따라 본인 또는 사전 동의를 받은 성인 출연자의
                  동작만 촬영하며, 비동의 타인·미성년자·민감 개인정보(신분증, 연락처, 주소 등)가 포함되지 않은 영상만
                  업로드하도록 설계되었습니다.
                </p>
                <p>
                  업로드된 영상(4~20초)은 접근이 통제된 비공개 버킷에 저장되며 AI 품질 검증, 피어 검수, 승인된 데이터
                  마켓 수출 용도로만 사용됩니다.
                </p>
                <p>Pi 로그인 시 UID와 사용자명만 연동되며, JSONL 데이터셋에는 개인 식별 정보가 포함되지 않습니다.</p>
              </>
            ) : (
              <>
                <p>
                  OneTake is built with Privacy-by-Design. Contributors may film themselves or consented adult
                  participants, and must not expose unauthorized bystanders, minors, or sensitive PII (IDs, phone
                  numbers, addresses).
                </p>
                <p>
                  Uploaded clips (4–20s) are stored in a private, access-controlled bucket solely for AI quality gating,
                  peer review, and authorized dataset exports.
                </p>
                <p>
                  Pi Authentication provides only your Pioneer UID and username. Verified OM1-compatible JSONL datasets
                  exclude personal profile identifiers.
                </p>
              </>
            )}
          </div>
        )}

        {infoModal === 'terms' && (
          <div className="mt-4 space-y-3 text-sm leading-relaxed text-slate-700">
            {locale === 'ko' ? (
              <>
                <p>
                  <strong>무관용 안전 정책:</strong> 음란·비동의 촬영·미성년자 노출·혐오·폭력·상업 음원(가요/MR)
                  사용은 즉시 차단되며 모든 보상이 몰수됩니다.
                </p>
                <p>
                  <strong>실력 기반 콘테스트 규정:</strong> 콘테스트는 우연·추첨이 아닌 실연 영상의 AI 품질 게이트와
                  피어 추천(50% 이상 시청 후 1인 1표)으로 순위가 결정되는 실력 경연입니다. 참가비(1 Pi)는 출품·분석·피드
                  등록 이용료이며, 동점 시 AI 적합도 우선, 부정 투표 시 즉시 실격됩니다.
                </p>
                <p>
                  <strong>단가 탄력 조정 안내:</strong> 플러스 패스, 콘테스트 참가비, 데이터 마켓 단가는 Pi 네트워크
                  시장 환경 및 운영 정책에 따라 사전 공지 후 탄력적으로 조정될 수 있습니다.
                </p>
              </>
            ) : (
              <>
                <p>
                  <strong>Zero-Tolerance Safety Policy:</strong> Sexually explicit, non-consensual, minor-involved,
                  hateful, violent, or copyrighted-music submissions are blocked immediately with all rewards forfeited.
                </p>
                <p>
                  <strong>Skill-Based Contest Rules (No Gambling):</strong> Contests are strictly skill- and peer-vote
                  competitions, never games of chance. Entry fees (1 Pi) cover submission, AI analysis, and hosting. Ties
                  break by AI quality score; automated voting triggers disqualification.
                </p>
                <p>
                  <strong>Dynamic Pricing Policy:</strong> Pass fees, contest entries, and data market prices may be
                  dynamically adjusted with prior notice based on Pi Network market conditions and operational policies.
                </p>
              </>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={() => setInfoModal(null)}
          className="mt-5 w-full rounded-none bg-emerald-600 btn-reflect-green py-3 text-[15px] font-extrabold text-white"
        >
          {locale === 'ko' ? '닫기 · 돌아가기' : 'Close & Back'}
        </button>
      </div>
    </div>
  ) : null;

  /* ---------- 초기 로딩 스플래시: 로그인/빈 화면 깜빡임 없이 단번에 전환 ---------- */
  if (booting && !user) {
    return (
      <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center bg-[#F5F7FA] px-6 text-center text-[#0F172A]">
        <div className="animate-cam-spin flex h-20 w-20 items-center justify-center rounded-3xl bg-gradient-to-br from-emerald-500 to-emerald-700 p-1.5 text-white shadow-xl shadow-emerald-600/25">
          <OneTakeLogoMark className="h-full w-full" />
        </div>
        <p className="mt-5 text-xs font-extrabold uppercase tracking-[0.26em] text-emerald-600">
          Your Signature Action
        </p>
        <h1 className="mt-1.5 text-4xl font-extrabold tracking-tight text-[#0F172A]">OneTake</h1>
        <p className="mt-3 text-sm font-semibold text-slate-500">Loading...</p>
      </div>
    );
  }

  /* ---------- Pi 로그인 게이트: 깔끔한 밝은 생활형 첫 화면 ---------- */
  if (!user) {
    const inPiBrowser = typeof window !== 'undefined' && detectEnvironment() !== 'web';
    return (
      <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center bg-[#F5F7FA] px-6 text-center text-[#0F172A]">
        <div className="absolute right-4 top-4 flex items-center rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 shadow-sm">
          <Globe className="mr-1.5 h-3.5 w-3.5 text-emerald-600" />
          <select
            aria-label="Language"
            value={locale}
            onChange={(e) => changeLocale(e.target.value as Locale)}
            className="bg-transparent text-xs font-bold text-[#0F172A] focus:outline-none"
          >
            {SUPPORTED_LOCALES.map((loc) => (
              <option key={loc.code} value={loc.code} className="bg-white text-[#0F172A]">
                {loc.short}
              </option>
            ))}
          </select>
        </div>

        <div className="animate-cam-enter flex h-20 w-20 items-center justify-center rounded-3xl bg-gradient-to-br from-emerald-500 to-emerald-700 p-1.5 text-white shadow-lg shadow-emerald-600/25">
          <OneTakeLogoMark className="h-full w-full" />
        </div>
        <p className="mt-5 text-xs font-extrabold uppercase tracking-[0.26em] text-emerald-600">
          Your Signature Action
        </p>
        <h1 className="mt-1.5 text-4xl font-extrabold tracking-tight text-[#0F172A]">OneTake</h1>
        <p className="mt-2 text-sm font-medium text-slate-600">{t.loginGateTitle}</p>

        <div className="mt-5 flex flex-wrap justify-center gap-2 text-xs font-semibold text-slate-600">
          <span className="rounded-full border border-slate-200 bg-white px-3 py-1">{u.chipUncut}</span>
          <span className="rounded-full border border-slate-200 bg-white px-3 py-1">{u.chipShort}</span>
          <span className="rounded-full border border-slate-200 bg-white px-3 py-1">{u.chipReward}</span>
        </div>

        <div className="mt-7 w-full rounded-3xl border border-slate-200 bg-white p-6 text-left shadow-sm">
          <p className="text-sm leading-relaxed text-slate-600">{t.loginGateSub}</p>

          {!inPiBrowser && !booting && (
            <p className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-medium leading-relaxed text-amber-800">
              {t.openInPiBrowser}
            </p>
          )}

          <button
            onClick={() => void handleSignIn(false)}
            disabled={busyAuth || booting}
            className="mt-5 w-full rounded-none bg-emerald-600 btn-reflect-green py-4 text-base font-extrabold text-white shadow-sm transition hover:bg-emerald-700 active:scale-[0.99] disabled:opacity-50"
          >
            {t.signInPi}
          </button>

          {DEMO_MODE_ALLOWED && (
            <button
              onClick={() => void handleSignIn(true)}
              disabled={busyAuth}
              className="mt-2.5 w-full rounded-none border border-slate-200 bg-slate-50 py-2.5 text-xs font-semibold text-slate-600"
            >
              {t.signInDemo} (dev only)
            </button>
          )}
        </div>

        {toast && <p className="mt-4 text-sm font-semibold text-rose-600">{toast}</p>}

        <div className="mt-6 flex justify-center gap-5 text-xs font-medium text-slate-500">
          <button type="button" onClick={() => setInfoModal('privacy')} className="hover:text-[#0F172A]">
            {t.privacyLink}
          </button>
          <button type="button" onClick={() => setInfoModal('terms')} className="hover:text-[#0F172A]">
            {t.termsLink}
          </button>
        </div>
      {infoModalEl}
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col bg-[#F5F7FA] pb-14 text-[#0F172A]">
      {/* Top Header + Sticky 4-Tab Navigation */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="flex items-center justify-between gap-2 px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-emerald-700 p-0.5 text-white shadow-sm">
              <OneTakeLogoMark className="h-full w-full" />
            </div>
            <div className="min-w-0">
              <span className="text-base font-extrabold tracking-tight text-[#0F172A]">OneTake</span>
              <p className="truncate text-[11px] font-medium text-slate-500">{t.brandTagline}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex items-center rounded-xl border border-slate-200 bg-slate-50 px-2 py-1.5">
              <Globe className="mr-1 h-3.5 w-3.5 text-emerald-600" />
              <select
                aria-label="Language"
                value={locale}
                onChange={(e) => changeLocale(e.target.value as Locale)}
                className="bg-transparent text-xs font-bold text-[#0F172A] focus:outline-none"
              >
                {SUPPORTED_LOCALES.map((loc) => (
                  <option key={loc.code} value={loc.code} className="bg-white text-[#0F172A]">
                    {loc.short}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => setMyRoomOpen(true)}
              className="inline-flex items-center gap-1 rounded-none border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[13px] font-bold text-emerald-700 hover:bg-emerald-100"
            >
              <User className="h-3.5 w-3.5 shrink-0" />
              @{user.username}
            </button>
          </div>
        </div>

        {/* 고정 5대 핵심 메뉴 (간격 축소 & 12px 폰트 확대) */}
        <nav className="grid grid-cols-5 gap-0.5 border-t border-slate-100 px-1.5 py-1.5">
          {(
            [
              ['feed', t.navFeed, CheckCircle2],
              ['missions', t.navMissions, Video],
              ['contest', u.navContest, Trophy],
              ['solohost', locale === 'ko' ? '마켓' : locale === 'en' ? 'Market' : t.navSoloHost, Cpu],
              ['pass', t.navPass, Award],
            ] as const
          ).map(([id, label, Icon]) => {
            const active = tab === id;
            return (
              <button
                key={id}
                onClick={() => setTab(id)}
                className={`flex flex-col items-center justify-center gap-0.5 rounded-none px-0 py-1.5 text-[12px] font-extrabold leading-tight tracking-tighter transition ${
                  active ? 'bg-emerald-600 btn-reflect-green text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="whitespace-nowrap">{label}</span>
              </button>
            );
          })}
        </nav>
      </header>

      {/* Toast */}
      {toast && (
        <div className="fixed left-1/2 top-28 z-[70] -translate-x-1/2 rounded-full border border-emerald-200 bg-[#0F172A] px-4 py-2 text-xs font-bold text-white shadow-lg">
          {toast}
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 space-y-4 px-3 pt-3.5">

        {/* TAB 1: MISSIONS & CAPTURE — 한눈에 보고 1탭으로 촬영창 진입 */}
        {tab === 'missions' && (() => {
          const pendingCount = clips.filter((c) => c.status === 'pending').length;
          const dailyPool = missions.filter(
            (m) => m.id !== 'm-contest-moonwalk' && m.id !== 'm-desk-reset',
          );
          const dayIndex =
            dailyPool.length > 0
              ? Math.floor((Date.now() + 9 * 3600_000) / 86_400_000) % dailyPool.length
              : 0;
          const featured = dailyPool[dayIndex] ?? missions.find((m) => m.id !== 'm-contest-moonwalk') ?? missions[0];
          const freeMission = missions.find((m) => m.id === 'm-desk-reset') ?? missions[1] ?? featured;
          const topicMissions = filteredMissions.filter(
            (m) =>
              m.id !== 'm-contest-moonwalk' &&
              m.id !== 'm-desk-reset' &&
              !(missionFilter === 'all' && featured && m.id === featured.id),
          );
          return (
            <div className="animate-rise space-y-3">
              {/* 상단 1줄 헤더 + 검수 바로가기 */}
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-extrabold text-slate-600">
                  {locale === 'ko' ? '🎯 주제를 누르면 바로 촬영창이 열립니다' : '🎯 Tap any topic to open camera'}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setFeedFilter(pendingCount > 0 ? 'pending' : 'all');
                    setTab('feed');
                  }}
                  className="shrink-0 rounded-none border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-bold text-sky-700"
                >
                  {u.reviewCountBtn(pendingCount)}
                </button>
              </div>

              {/* 1) 상단 2열 퀵 스타트 듀오: 자유 주제 | 오늘의 주제 */}
              <div className="grid grid-cols-2 gap-2.5">
                {freeMission && (
                  <button
                    type="button"
                    onClick={() => openMissionCapture(freeMission)}
                    className="flex flex-col justify-between rounded-2xl border-2 border-emerald-500 bg-gradient-to-br from-emerald-600 to-emerald-700 p-3.5 text-left text-white shadow-sm transition active:scale-[0.98]"
                  >
                    <div>
                      <span className="inline-flex items-center rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-extrabold text-white">
                        ✨{' '}
                        {locale === 'ko'
                          ? '자유 주제 · 100 TK'
                          : locale === 'ja'
                            ? '自由テーマ · 100 TK'
                            : locale === 'zh'
                              ? '自由主题 · 100 TK'
                              : locale === 'es'
                                ? 'Tema libre · 100 TK'
                                : locale === 'vi'
                                  ? 'Tự do · 100 TK'
                                  : locale === 'id'
                                    ? 'Bebas · 100 TK'
                                    : 'Free Topic · 100 TK'}
                      </span>
                      <h2 className="mt-2 text-[15px] font-extrabold leading-snug">
                        {locale === 'ko'
                          ? '내 시그니처 액션'
                          : locale === 'ja'
                            ? '自分の得意アクション'
                            : locale === 'zh'
                              ? '我的招牌动作'
                              : locale === 'es'
                                ? 'Tu Acción Insignia'
                                : locale === 'vi'
                                  ? 'Hành Động Đặc Trưng'
                                  : locale === 'id'
                                    ? 'Aksi Khasmu'
                                    : 'Your Signature Action'}
                      </h2>
                      <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-emerald-50/90">
                        {locale === 'ko'
                          ? '요리·취미·운동 무엇이든 5~15초'
                          : 'Any uncut 5–15s skill you love'}
                      </p>
                    </div>
                    <div className="mt-3 inline-flex items-center gap-1 text-xs font-extrabold text-white">
                      <Play className="h-3.5 w-3.5 fill-current" />
                      {locale === 'ko' ? '바로 촬영 →' : 'Shoot Now →'}
                    </div>
                  </button>
                )}

                {featured && (
                  <button
                    type="button"
                    onClick={() => openMissionCapture(featured)}
                    className="flex flex-col justify-between rounded-2xl border-2 border-amber-300 bg-amber-50/70 p-3.5 text-left text-[#0F172A] shadow-sm transition hover:bg-amber-50 active:scale-[0.98]"
                  >
                    <div>
                      <span className="inline-flex items-center rounded-full bg-amber-200/80 px-2 py-0.5 text-[10px] font-extrabold text-amber-900">
                        📅 {u.todayChallenge} · {featured.rewardAp ?? 100} TK
                      </span>
                      <h2 className="mt-2 line-clamp-2 text-[15px] font-extrabold leading-snug text-[#0F172A]">
                        {pickLocalized(featured.title, locale)}
                      </h2>
                      <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-slate-600">
                        {pickLocalized(featured.instruction, locale)}
                      </p>
                    </div>
                    <div className="mt-3 inline-flex items-center gap-1 text-xs font-extrabold text-amber-900">
                      <Video className="h-3.5 w-3.5" />
                      {locale === 'ko' ? '오늘 주제 도전 →' : 'Try Daily →'}
                    </div>
                  </button>
                )}
              </div>

              {/* 2) 주제 미션 카테고리 필터 */}
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-0.5">
                {(
                  [
                    ['all', t.tabAll],
                    ['daily_habit', t.tabHabit],
                    ['robot_edge', t.tabRobot],
                    ['custom_bounty', t.tabBounty],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    onClick={() => setMissionFilter(key)}
                    className={`shrink-0 rounded-none px-3 py-1.5 text-xs font-bold transition ${
                      missionFilter === key
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'border border-slate-200 bg-white text-slate-600 hover:border-emerald-300'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* 3) 중복 제거된 컴팩트 1탭 주제 미션 리스트 */}
              <div className="space-y-2">
                {topicMissions.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => openMissionCapture(m)}
                    className="flex w-full items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-3.5 py-3 text-left shadow-sm transition hover:border-emerald-400 active:scale-[0.99]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 text-[10px] font-bold">
                        <span
                          className={`rounded-full px-2 py-0.5 ${
                            m.kind === 'daily_habit'
                              ? 'bg-emerald-50 text-emerald-700'
                              : m.kind === 'robot_edge'
                                ? 'bg-sky-50 text-sky-700'
                                : 'bg-amber-50 text-amber-700'
                          }`}
                        >
                          {formatKind(m.kind, t)}
                        </span>
                        <span className="font-extrabold text-emerald-700">
                          {m.kind === 'robot_edge' || m.kind === 'custom_bounty'
                            ? CLIP_RULES.PRO_REWARD_TK
                            : CLIP_RULES.BASE_REWARD_TK}{' '}
                          TK
                        </span>
                        {(m.kind === 'robot_edge' || m.kind === 'custom_bounty') && (
                          <span className="rounded-full bg-sky-100 px-1.5 py-0.5 font-extrabold text-sky-800">
                            AI {CLIP_RULES.PRO_MIN_QUALITY_SCORE}+
                          </span>
                        )}
                        {m.bountyPi > 0 && (
                          <span className="rounded-full bg-amber-100 px-1.5 py-0.5 font-extrabold text-amber-800">
                            {u.bountyLabel(m.bountyPi)}
                          </span>
                        )}
                        <span className="text-slate-400">
                          · {m.completedCount}/{m.targetCount}
                        </span>
                      </div>
                      <h3 className="mt-1 truncate text-[15px] font-extrabold text-[#0F172A]">
                        {pickLocalized(m.title, locale)}
                      </h3>
                      <p className="mt-0.5 line-clamp-1 text-xs text-slate-500">
                        {pickLocalized(m.instruction, locale)}
                      </p>
                    </div>
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                      <Play className="h-4 w-4 fill-current" />
                    </div>
                  </button>
                ))}
              </div>
            </div>
          );
        })()}

        {/* TAB 2: PLAYGROUND FEED — 입장 즉시 Top 영상이 바로 노출됨 */}
        {tab === 'feed' && (
          <div className="animate-rise space-y-3.5">
            <div className="space-y-2">
              <h2 className="text-lg font-extrabold tracking-tight text-[#0F172A]">{t.feedTitle}</h2>
              <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
                <button
                  type="button"
                  onClick={() => {
                    setFeedFilter('all');
                    setFeedSort('latest');
                  }}
                  className={`shrink-0 whitespace-nowrap rounded-none px-3 py-1.5 text-[13px] font-bold transition ${
                    feedFilter === 'all' && feedSort === 'latest'
                      ? 'bg-emerald-600 btn-reflect-green text-white shadow-sm'
                      : 'border border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  {locale === 'ko' ? '🕒 최신순' : '🕒 Latest'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFeedFilter('all');
                    setFeedSort('popular');
                  }}
                  className={`shrink-0 whitespace-nowrap rounded-none px-3 py-1.5 text-[13px] font-bold transition ${
                    feedFilter === 'all' && feedSort === 'popular'
                      ? 'bg-emerald-600 btn-reflect-green text-white shadow-sm'
                      : 'border border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  {u.filterTop}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFeedFilter('pending');
                    setFeedSort('latest');
                  }}
                  className={`shrink-0 whitespace-nowrap rounded-none px-3 py-1.5 text-[13px] font-bold transition ${
                    feedFilter === 'pending'
                      ? 'bg-sky-600 text-white shadow-sm'
                      : 'border border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  {u.filterPendingShort}
                </button>
                <button
                  type="button"
                  onClick={() => setFeedFilter('verified')}
                  className={`shrink-0 whitespace-nowrap rounded-none px-3 py-1.5 text-[13px] font-bold transition ${
                    feedFilter === 'verified'
                      ? 'bg-amber-500 text-white shadow-sm'
                      : 'border border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  {u.filterDoneShort}
                </button>
              </div>

              {/* 피드 검색바 & 카테고리 분류 칩 */}
              <div className="space-y-2 pt-0.5">
                <div className="relative flex items-center">
                  <Search className="pointer-events-none absolute left-3 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    value={feedSearch}
                    onChange={(e) => setFeedSearch(e.target.value)}
                    placeholder={locale === 'ko' ? '제목 또는 @아이디 검색...' : 'Search title or @username...'}
                    className="w-full rounded-none border border-slate-200 bg-white py-2 pl-9 pr-8 text-[13px] text-[#0F172A] placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
                  />
                  {feedSearch && (
                    <button
                      type="button"
                      onClick={() => setFeedSearch('')}
                      aria-label="Clear search"
                      className="absolute right-2.5 text-slate-400 hover:text-slate-600"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
                <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                  {(
                    [
                      ['all', locale === 'ko' ? '전체 분류' : 'All Topics'],
                      ['hand', locale === 'ko' ? '손기술' : 'Hand Tricks'],
                      ['daily', locale === 'ko' ? '일상·요리' : 'Daily & Kitchen'],
                      ['wellness', locale === 'ko' ? '웰니스' : 'Wellness'],
                      ['contest', locale === 'ko' ? '콘테스트' : 'Contest'],
                      ['bounty', locale === 'ko' ? 'Pi 의뢰' : 'Pi Bounties'],
                    ] as const
                  ).map(([catKey, label]) => (
                    <button
                      key={catKey}
                      type="button"
                      onClick={() => setFeedCategory(catKey)}
                      className={`shrink-0 whitespace-nowrap rounded-none px-2.5 py-1 text-xs font-bold transition ${
                        feedCategory === catKey
                          ? 'bg-[#0F172A] text-white'
                          : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {filteredClips.length === 0 ? (
              <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 shadow-sm">
                {t.emptyClips}
              </div>
            ) : (
              <div className="space-y-3.5">
                {/* 1) TOP 1 스포트라이트 히어로 무대 */}
                {(() => {
                  const c = filteredClips[0];
                  const alreadyVoted = Boolean(user && c.votedBy[user.uid]);
                  const isMine = isOwnClip(c);
                  const watchedSec = watchedSecondsByClip[c.id] ?? 0;
                  const requiredWatchSec = Math.max(3, Math.ceil((c.durationSec || 6) / 2));
                  const canSubmitReview = !c.videoUrl || watchedSec >= requiredWatchSec;
                  const { displayTitle, displayTip } = getLocalizedClipText(c);
                  return (
                    <div
                      key={c.id}
                      className="overflow-hidden rounded-3xl border-2 border-emerald-500/40 bg-white shadow-md"
                    >
                      <div className="flex items-center justify-between bg-gradient-to-r from-[#0F172A] to-emerald-900 px-3.5 py-2 text-xs font-extrabold text-white">
                        <span className="inline-flex items-center gap-1.5 text-amber-300">
                          <Flame className="h-3.5 w-3.5" />
                          {feedSort === 'popular'
                            ? locale === 'ko'
                              ? 'TOP 1 스포트라이트'
                              : 'TOP 1 SPOTLIGHT'
                            : locale === 'ko'
                              ? '최신 스포트라이트'
                              : 'LATEST SPOTLIGHT'}
                        </span>
                        <span className="text-[11px] font-bold text-emerald-200">
                          {formatCountryBadge(c)} · @{c.username}
                        </span>
                      </div>

                      <div className="p-3.5">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="min-w-0 flex-1 truncate text-base font-extrabold text-[#0F172A]">
                            {displayTitle}
                          </h3>
                          <div className="flex shrink-0 items-center gap-1">
                            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-extrabold text-emerald-700">
                              👍 {c.passVotes}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                                c.status === 'verified'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : c.status === 'rejected'
                                    ? 'bg-rose-50 text-rose-700'
                                    : 'bg-amber-50 text-amber-700'
                              }`}
                            >
                              {c.status === 'verified'
                                ? t.statusVerified
                                : c.status === 'rejected'
                                  ? t.statusRejected
                                  : t.statusPending}
                            </span>
                          </div>
                        </div>

                        {c.videoUrl ? (
                          <video
                            controls
                            playsInline
                            preload="none"
                            poster={c.thumbnailUrl ?? undefined}
                            src={`${c.videoUrl}?token=${encodeURIComponent(getAuthToken() || '')}`}
                            onPlay={(e) => {
                              if (playingVideoRef.current && playingVideoRef.current !== e.currentTarget) {
                                playingVideoRef.current.pause();
                              }
                              playingVideoRef.current = e.currentTarget;
                            }}
                            onTimeUpdate={(e) => {
                              const sec = Math.floor(e.currentTarget.currentTime);
                              if (sec > (watchedSecondsByClip[c.id] ?? 0)) {
                                setWatchedSecondsByClip((prev) => ({ ...prev, [c.id]: sec }));
                              }
                            }}
                            className="mx-auto mt-2.5 block h-auto max-h-[380px] w-full rounded-2xl border border-slate-200 bg-black object-cover"
                          />
                        ) : (
                          c.thumbnailUrl && (
                            <img
                              src={c.thumbnailUrl}
                              alt={displayTitle}
                              className="mx-auto mt-2.5 block h-auto max-h-[360px] w-auto max-w-full rounded-2xl border border-slate-200 bg-slate-100"
                            />
                          )
                        )}

                        <div className="mt-2 flex flex-wrap items-center gap-1 text-[11px] font-bold">
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700">
                            {t.qualityScore} {c.aiQualityScore}{u.scoreUnit}
                          </span>
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">
                            {c.durationSec}s ·{' '}
                            {c.viewpoint === 'egocentric_hand'
                              ? locale === 'ko'
                                ? '셀카'
                                : 'Selfie'
                              : locale === 'ko'
                                ? '후면'
                                : 'Rear'}
                          </span>
                          <span className="rounded-full bg-sky-50 px-2 py-0.5 text-sky-700">
                            {u.safetyVerified}
                          </span>
                          <span className="ml-auto text-[11px] font-semibold text-slate-500">
                            {c.passVotes} 👍 / {c.rejectVotes} 👎
                          </span>
                          {!isMine && (
                            <button
                              type="button"
                              onClick={() => void handleReportClip(c.id)}
                              className="rounded-none border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-bold text-rose-600 hover:bg-rose-100"
                            >
                              {t.reportUnsafe}
                            </button>
                          )}
                        </div>

                        <p className="mt-1.5 line-clamp-2 rounded-xl bg-slate-50 px-2.5 py-1.5 text-xs leading-snug text-slate-600">
                          <strong className="text-emerald-700">{t.coachingTipTitle}:</strong> {displayTip}
                        </p>

                        <div className="mt-2">
                          {isMine ? (
                            <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-500">
                              <span className="truncate">{t.myClipWaiting}</span>
                              <div className="flex shrink-0 items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => void handleShareLink('OneTake', buildChallengeShareText(c, displayTitle))}
                                  className="inline-flex items-center gap-1 rounded-none border border-emerald-200 bg-white px-2.5 py-1 text-xs font-bold text-emerald-700 hover:bg-emerald-50"
                                >
                                  <Share2 className="h-3 w-3" />
                                  {u.shareClipBtn}
                                </button>
                                {!c.rewardPaid && (
                                  <button
                                    type="button"
                                    disabled={deletingClipId === c.id}
                                    onClick={() => setConfirmDeleteClip(c)}
                                    className="inline-flex items-center gap-1 rounded-none border border-rose-200 bg-white px-2.5 py-1 text-xs font-bold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                    {locale === 'ko' ? '삭제' : 'Delete'}
                                  </button>
                                )}
                              </div>
                            </div>
                          ) : alreadyVoted || c.status !== 'pending' ? (
                            <div
                              className={`rounded-xl py-1.5 text-center text-xs font-bold ${
                                c.status === 'rejected'
                                  ? 'bg-rose-50 text-rose-600'
                                  : 'bg-emerald-50 text-emerald-700'
                              }`}
                            >
                              {c.status === 'rejected'
                                ? locale === 'ko'
                                  ? 'AI 기준 미달 (반려)'
                                  : 'Rejected by AI Gate'
                                : t.alreadyVoted}
                            </div>
                          ) : (
                            <div className="space-y-1.5">
                              <div className="grid grid-cols-2 gap-2">
                                <button
                                  disabled={!canSubmitReview}
                                  onClick={() => void handleVote(c.id, 'pass')}
                                  className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-none bg-emerald-600 btn-reflect-green py-2.5 text-[13px] font-extrabold text-white shadow-sm transition hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-500"
                                >
                                  <ThumbsUp className="h-3.5 w-3.5 shrink-0" />
                                  {t.votePass} (+5 TK)
                                </button>
                                <button
                                  disabled={!canSubmitReview}
                                  onClick={() => void handleVote(c.id, 'reject')}
                                  className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-none border border-rose-200 bg-rose-50 py-2.5 text-[13px] font-bold text-rose-700 transition hover:bg-rose-100 disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400"
                                >
                                  <ThumbsDown className="h-3.5 w-3.5 shrink-0" />
                                  {t.voteReject}
                                </button>
                              </div>
                              <p className="text-center text-[11px] text-slate-500">
                                {!canSubmitReview
                                  ? u.watchHalfPrompt(watchedSec, requiredWatchSec)
                                  : u.consensusHint}
                              </p>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* 2) 2열 미니멀 쇼츠 그리드 (터치 시 풀스크린 자동 넘김 플레이어) */}
                {filteredClips.length > 1 && (
                  <div className="grid grid-cols-2 gap-2.5">
                    {filteredClips.slice(1, feedVisibleCount).map((c) => {
                      const { displayTitle } = getLocalizedClipText(c);
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setActiveFeedClipId(c.id)}
                          className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-left shadow-sm transition hover:border-emerald-400 active:scale-[0.99]"
                        >
                          <div className="relative aspect-[3/4] w-full overflow-hidden bg-slate-900">
                            {c.thumbnailUrl ? (
                              <img
                                src={c.thumbnailUrl}
                                alt={displayTitle}
                                className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-slate-800 to-emerald-950 text-emerald-300">
                                <Play className="h-10 w-10 opacity-80" />
                              </div>
                            )}
                            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/30" />
                            <div className="absolute left-2 top-2 rounded-full bg-black/65 px-2 py-0.5 text-[11px] font-extrabold text-white backdrop-blur-sm">
                              👍 {c.passVotes}
                            </div>
                            <div className="absolute right-2 top-2 rounded-full bg-black/65 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-300 backdrop-blur-sm">
                              {c.durationSec}s
                            </div>
                            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-sm transition group-hover:scale-110 group-hover:bg-emerald-600/85">
                                <Play className="ml-0.5 h-4 w-4 fill-current" />
                              </span>
                            </div>
                            <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between gap-1">
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                                  c.status === 'verified'
                                    ? 'bg-emerald-500/90 text-white'
                                    : c.status === 'rejected'
                                      ? 'bg-rose-500/90 text-white'
                                      : 'bg-sky-500/90 text-white'
                                }`}
                              >
                                {c.status === 'verified'
                                  ? t.statusVerified
                                  : c.status === 'rejected'
                                    ? t.statusRejected
                                    : locale === 'ko'
                                      ? '검수 +5TK'
                                      : 'Review +5TK'}
                              </span>
                              <span className="rounded-full bg-black/60 px-1.5 py-0.5 text-[10px] font-bold text-slate-200">
                                {c.aiQualityScore}{u.scoreUnit}
                              </span>
                            </div>
                          </div>
                          <div className="p-2.5">
                            <div className="line-clamp-1 text-[13px] font-extrabold text-[#0F172A]">{displayTitle}</div>
                            <div className="mt-0.5 flex items-center justify-between gap-1 text-[11px] font-semibold text-slate-500">
                              <span className="truncate">@{c.username}</span>
                              <span className="shrink-0 text-[10px] font-bold text-slate-600">
                                {formatCountryBadge(c)}
                              </span>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {filteredClips.length > feedVisibleCount && (
                  <button
                    type="button"
                    onClick={() => setFeedVisibleCount((n) => n + 8)}
                    className="w-full rounded-none border border-slate-200 bg-white py-3 text-xs font-extrabold text-slate-700 shadow-sm hover:bg-slate-50"
                  >
                    {locale === 'ko'
                      ? `영상 더 보기 (${filteredClips.length - feedVisibleCount}개 남음)`
                      : `Load more (${filteredClips.length - feedVisibleCount} left)`}
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB: SPECIAL CONTEST ARENA */}
        {tab === 'contest' && (() => {
          const contestMission = missions.find((m) => m.id === CONTEST.ID);
          const contestEntered = ledger.some((e) => e.memo.startsWith(`contest:${CONTEST.ID}:`));
          const contestClips = clips
            .filter((c) => c.missionId === CONTEST.ID && Boolean(c.videoUrl))
            .sort(
              (a, b) =>
                b.passVotes - a.passVotes ||
                b.aiQualityScore - a.aiQualityScore ||
                b.createdAt.localeCompare(a.createdAt),
            );
          const entryCount = Math.max(contestMission?.completedCount ?? 0, contestClips.length);
          const contestPoolPi = (entryCount * CONTEST.ENTRY_FEE_PI * CONTEST.POOL_RATIO).toFixed(1);
          const rankMedals = ['🥇 1', '🥈 2', '🥉 3'];
          const contestTitleDisplay =
            locale === 'ko' ? '제1회 원테이크\n문워크 콘테스트' : '1st OneTake\nMoonwalk Contest';
          const handleContestTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
            const touch = e.touches[0];
            if (!touch) return;
            contestTouchStartXRef.current = touch.clientX;
            contestTouchStartYRef.current = touch.clientY;
            setContestDragging(true);
          };
          const handleContestTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
            const startX = contestTouchStartXRef.current;
            const startY = contestTouchStartYRef.current;
            if (startX === null || startY === null) return;
            const touch = e.touches[0];
            if (!touch) return;
            const rawDx = touch.clientX - startX;
            const dy = Math.abs(touch.clientY - startY);
            if (Math.abs(rawDx) < dy) return;
            const damped =
              (contestSlide === 0 && rawDx > 0) || (contestSlide === 1 && rawDx < 0)
                ? rawDx * 0.25
                : Math.max(-280, Math.min(280, rawDx));
            setContestDragX(damped);
          };
          const handleContestTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
            const startX = contestTouchStartXRef.current;
            contestTouchStartXRef.current = null;
            contestTouchStartYRef.current = null;
            setContestDragging(false);
            if (startX === null) {
              setContestDragX(0);
              return;
            }
            const touch = e.changedTouches[0];
            if (touch) {
              const dx = startX - touch.clientX;
              if (dx > 50 && contestSlide === 0) setContestSlide(1);
              else if (dx < -50 && contestSlide === 1) setContestSlide(0);
            }
            setContestDragX(0);
          };
          return (
            <div className="animate-rise space-y-4">
              {/* 좌우 스와이프 콘테스트 포스터 캐러셀 (화이트 배경 · 실시간 손가락 밀림 트랙) */}
              <div
                onTouchStart={handleContestTouchStart}
                onTouchMove={handleContestTouchMove}
                onTouchEnd={handleContestTouchEnd}
                className="relative"
              >
                {/* 좌우 스와이프 상단 바 + 인디케이터 */}
                <div className="mb-2 flex items-center justify-between px-1">
                  <div className="flex items-center gap-1.5">
                    {[0, 1].map((idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setContestSlide(idx as 0 | 1)}
                        aria-label={`Contest ${idx + 1}`}
                        className={`h-2 rounded-full transition-all ${
                          contestSlide === idx ? 'w-6 bg-emerald-600' : 'w-2 bg-slate-300'
                        }`}
                      />
                    ))}
                    <span className="ml-1 text-[11px] font-bold text-slate-500">
                      {contestSlide + 1} / 2 · {locale === 'ko' ? '좌우 스와이프' : 'Swipe'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={contestSlide === 0}
                      onClick={() => setContestSlide(0)}
                      aria-label="Previous contest"
                      className="rounded-none border border-slate-200 bg-white p-1.5 text-slate-700 shadow-sm disabled:opacity-30"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={contestSlide === 1}
                      onClick={() => setContestSlide(1)}
                      aria-label="Next contest"
                      className="rounded-none border border-slate-200 bg-white p-1.5 text-slate-700 shadow-sm disabled:opacity-30"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="overflow-hidden rounded-3xl bg-white shadow-sm">
                  <div
                    style={{
                      transform: `translateX(calc(-${contestSlide * 50}% + ${contestDragX}px))`,
                    }}
                    className={`flex w-[200%] ${contestDragging ? '' : 'transition-transform duration-300 ease-out'}`}
                  >
                    {/* SLIDE 1: 제1회 원테이크 문워크 콘테스트 — 대형 매거진 포스터 */}
                    <div className="w-1/2 shrink-0 bg-white p-0.5">
                      <div className="relative min-h-[370px] overflow-hidden rounded-3xl border border-amber-400/50 bg-[#0B1120] text-white shadow-lg">
                        <img
                          src="/images/moonwalk-poster.jpg"
                          alt={u.contestTitle}
                          className="absolute inset-0 h-full w-full object-cover opacity-55"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-[#060B16] via-[#0B1120]/70 to-[#064E3B]/45" />

                        <button
                          type="button"
                          onClick={() => setContestSlide(1)}
                          aria-label="Next contest"
                          className="absolute right-2.5 top-1/2 z-10 -translate-y-1/2 rounded-full border border-white/25 bg-black/45 p-1.5 text-white backdrop-blur-sm hover:bg-black/65"
                        >
                          <ChevronRight className="h-5 w-5" />
                        </button>

                        <div className="relative flex min-h-[370px] flex-col justify-between p-6">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center rounded-full bg-amber-400 px-3 py-1 text-[11px] font-black tracking-wide text-[#0F172A] shadow-sm">
                              ● LIVE · 1 Pi
                            </span>
                            <span className="rounded-full border border-emerald-300/40 bg-emerald-500/25 px-3 py-1 text-xs font-extrabold text-emerald-200 backdrop-blur-sm">
                              🏆 {contestPoolPi} π Pool
                            </span>
                          </div>

                          <div className="my-6">
                            <p className="text-[11px] font-extrabold uppercase tracking-[0.26em] text-amber-300">
                              ONETAKE SPECIAL ARENA
                            </p>
                            <h2 className="mt-2 whitespace-pre-line text-[30px] font-black leading-[1.15] tracking-tight text-white drop-shadow-md">
                              {contestTitleDisplay}
                            </h2>
                            <p className="mt-2.5 text-sm font-semibold text-slate-200">
                              {locale === 'ko'
                                ? '편집 없이 5~15초 원테이크! 전 세계 파이오니어와 실력으로 겨루세요.'
                                : 'One uncut 5–15s Moonwalk take! Compete with global Pioneers.'}
                            </p>
                          </div>

                          {contestMission && (
                            <button
                              type="button"
                              disabled={busyPay}
                              onClick={() => openMissionCapture(contestMission)}
                              className="flex w-full items-center justify-center gap-2 rounded-none bg-gradient-to-r from-amber-400 to-emerald-400 py-3.5 text-[16px] font-black text-[#0F172A] shadow-lg transition hover:brightness-105 active:scale-[0.99] disabled:opacity-50"
                            >
                              <Trophy className="h-5 w-5" />
                              {contestEntered
                                ? locale === 'ko'
                                  ? '내 문워크 원테이크 촬영하기 →'
                                  : 'Shoot Your Moonwalk Take →'
                                : u.contestShootBtn}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* SLIDE 2: 브랜드 스폰서 콘테스트 (오픈 예정) */}
                    <div className="w-1/2 shrink-0 bg-white p-0.5">
                      <div className="relative min-h-[370px] overflow-hidden rounded-3xl border border-indigo-300/60 bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 p-6 text-white shadow-lg">
                        <button
                          type="button"
                          onClick={() => setContestSlide(0)}
                          aria-label="Previous contest"
                          className="absolute left-2.5 top-1/2 z-10 -translate-y-1/2 rounded-full border border-white/25 bg-black/45 p-1.5 text-white backdrop-blur-sm hover:bg-black/65"
                        >
                          <ChevronLeft className="h-5 w-5" />
                        </button>

                        <div className="flex min-h-[322px] flex-col justify-between pl-4">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-400/25 px-3 py-1 text-[11px] font-extrabold text-indigo-200">
                              <Sparkles className="h-3 w-3" />
                              {locale === 'ko' ? '브랜드 스폰서 · 오픈 예정' : 'BRAND SPONSORED · COMING SOON'}
                            </span>
                            <span className="rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 text-[10px] font-bold text-amber-200">
                              500+ π Pool
                            </span>
                          </div>

                          <div className="my-5 flex items-center gap-4">
                            <div className="relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-white/20 bg-slate-800 shadow-inner">
                              <div className="absolute inset-0 grid grid-cols-4 grid-rows-4 opacity-90" aria-hidden="true">
                                {[
                                  'bg-indigo-400/60', 'bg-sky-300/40', 'bg-emerald-400/50', 'bg-indigo-500/70',
                                  'bg-slate-600/80', 'bg-amber-300/70', 'bg-white/75', 'bg-sky-400/50',
                                  'bg-indigo-500/60', 'bg-white/80', 'bg-amber-400/65', 'bg-slate-700/80',
                                  'bg-emerald-500/50', 'bg-indigo-400/60', 'bg-sky-500/40', 'bg-slate-600/70',
                                ].map((cls, i) => (
                                  <div key={i} className={cls} />
                                ))}
                              </div>
                              <div className="relative z-10 rounded bg-slate-950/65 px-1.5 py-0.5 text-[9px] font-black tracking-widest text-white/95 backdrop-blur-[2px]">
                                BRAND
                              </div>
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-[10px] font-extrabold uppercase tracking-[0.22em] text-indigo-300">
                                PARTNER ROADMAP
                              </p>
                              <h2 className="mt-1 whitespace-pre-line text-2xl font-black leading-tight text-white">
                                {locale === 'ko'
                                  ? '글로벌 브랜드\n스폰서 콘테스트'
                                  : 'Global Brand\nSponsored Arena'}
                              </h2>
                            </div>
                          </div>

                          <p className="text-xs leading-relaxed text-slate-300">
                            {locale === 'ko'
                              ? '스폰서 브랜드가 상금 풀을 후원하고, 전 세계 파이오니어가 5~15초 원테이크로 참여하는 네이티브 광고 콘테스트입니다.'
                              : 'Partner brands fund the Pi prize pool while global Pioneers showcase creative 5–15s uncut takes.'}
                          </p>

                          <button
                            type="button"
                            onClick={() =>
                              showToast(
                                locale === 'ko'
                                  ? '브랜드 스폰서 콘테스트 및 Pi 생태계 제휴는 곧 정식 오픈됩니다!'
                                  : 'Brand-sponsored contests & Pi ecosystem partnerships opening soon!',
                              )
                            }
                            className="mt-4 w-full rounded-none border border-indigo-300/40 bg-indigo-500/30 py-3 text-xs font-extrabold text-indigo-100 transition hover:bg-indigo-500/45"
                          >
                            {locale === 'ko'
                              ? '브랜드 스폰서 · 광고 제휴 안내 (오픈 예정)'
                              : 'Sponsor a Contest · Partner Inquiry (Coming Soon)'}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* 자잘한 상금 분배 · 규정 · 공유는 깔끔한 접이식 메뉴로 정리 (1번 콘테스트 선택 시) */}
                {contestSlide === 0 && (
                  <div className="mt-2.5 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                    <button
                      type="button"
                      onClick={() => setContestDetailsOpen((prev) => !prev)}
                      className="flex w-full items-center justify-between px-4 py-3 text-xs font-extrabold text-[#0F172A] hover:bg-slate-50"
                    >
                      <span>
                        {locale === 'ko'
                          ? '📋 상금 분배(80%) · 참가 규정 · 공유하기'
                          : '📋 Prize Split (80%) · Rules · Share'}
                      </span>
                      <span className="text-slate-400">{contestDetailsOpen ? '▲' : '▼'}</span>
                    </button>
                    {contestDetailsOpen && (
                      <div className="space-y-2.5 border-t border-slate-100 px-4 py-3 text-xs text-slate-600">
                        <div className="flex items-center justify-between font-bold text-[#0F172A]">
                          <span>{u.contestPeriod}</span>
                          <span className="text-emerald-700">{u.contestPoolLabel(contestPoolPi, entryCount)}</span>
                        </div>
                        <div className="grid grid-cols-3 gap-1.5 text-center font-extrabold">
                          <div className="rounded-xl bg-amber-50 py-1.5 text-amber-800">🥇 1등 50%</div>
                          <div className="rounded-xl bg-slate-100 py-1.5 text-slate-700">🥈 2등 30%</div>
                          <div className="rounded-xl bg-orange-50 py-1.5 text-orange-800">🥉 3등 20%</div>
                        </div>
                        <ul className="space-y-1 text-[11px] leading-relaxed text-slate-500">
                          <li>
                            •{' '}
                            {locale === 'ko'
                              ? '참가비(1 Pi)의 80%가 상금 풀로 적립되며, AI 품질 통과 + 이웃 공정투표 상위 3명에게 지급됩니다.'
                              : '80% of entry fees (1 Pi) fund the prize pool for the top 3 community-voted entries.'}
                          </li>
                          <li>
                            •{' '}
                            {locale === 'ko'
                              ? 'AI 생성 영상 방지를 위해 인앱 실시간 카메라 촬영만 허용됩니다.'
                              : 'Live in-app camera recording only to prevent AI-generated video submissions.'}
                          </li>
                        </ul>
                        <button
                          type="button"
                          onClick={() =>
                            void handleShareLink(
                              locale === 'ko' ? '제1회 원테이크 문워크 콘테스트' : '1st OneTake Moonwalk Contest',
                              `${u.contestSub}`,
                            )
                          }
                          className="flex w-full items-center justify-center gap-1.5 rounded-none border border-emerald-200 bg-emerald-50 py-2 text-xs font-extrabold text-emerald-700 hover:bg-emerald-100"
                        >
                          <Share2 className="h-3.5 w-3.5" />
                          {u.shareContestBtn}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* 참가작 리스트 (콘테스트 1번 선택 시 표시) */}
              {contestSlide === 0 && (contestClips.length === 0 ? (
                <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center text-sm font-medium text-slate-500 shadow-sm">
                  {u.contestEmpty}
                </div>
              ) : (
                <div className="space-y-4">
                  {contestClips.map((c, idx) => {
                    const alreadyVoted = Boolean(user && c.votedBy[user.uid]);
                    const isMine = isOwnClip(c);
                    const watchedSec = watchedSecondsByClip[c.id] ?? 0;
                    const requiredWatchSec = Math.max(3, Math.ceil((c.durationSec || 6) / 2));
                    const canSubmitReview = !c.videoUrl || watchedSec >= requiredWatchSec;
                    return (
                      <div key={c.id} className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            {idx < 3 && (
                              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-extrabold text-amber-800">
                                {rankMedals[idx]}
                              </span>
                            )}
                            <span className="text-xs font-bold text-slate-600">@{c.username}</span>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-extrabold text-amber-800">
                              👍 {c.passVotes}
                            </span>
                            <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700">
                              {t.qualityScore} {c.aiQualityScore}{u.scoreUnit}
                            </span>
                          </div>
                        </div>

                        {c.videoUrl && (
                          <video
                            controls
                            playsInline
                            preload="none"
                            poster={c.thumbnailUrl ?? undefined}
                            src={`${c.videoUrl}?token=${encodeURIComponent(getAuthToken() || '')}`}
                            onPlay={(e) => {
                              if (playingVideoRef.current && playingVideoRef.current !== e.currentTarget) {
                                playingVideoRef.current.pause();
                              }
                              playingVideoRef.current = e.currentTarget;
                            }}
                            onTimeUpdate={(e) => {
                              const sec = Math.floor(e.currentTarget.currentTime);
                              if (sec > (watchedSecondsByClip[c.id] ?? 0)) {
                                setWatchedSecondsByClip((prev) => ({ ...prev, [c.id]: sec }));
                              }
                            }}
                            className="mx-auto mt-3 block h-auto max-h-[400px] w-full rounded-2xl border border-slate-200 bg-black object-cover"
                          />
                        )}

                        <div className="mt-3.5 border-t border-slate-100 pt-3.5">
                          <div className="mb-2.5 flex items-center justify-between text-xs text-slate-500">
                            <span>
                              {t.consensusStatus}: {c.passVotes} 👍 / {c.rejectVotes} 👎
                            </span>
                            {isMine && !c.rewardPaid && (
                              <button
                                type="button"
                                disabled={deletingClipId === c.id}
                                onClick={() => setConfirmDeleteClip(c)}
                                className="inline-flex items-center gap-1 rounded-none border border-rose-200 bg-white px-2.5 py-1 text-xs font-bold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                              >
                                <Trash2 className="h-3 w-3" />
                                {locale === 'ko' ? '삭제' : 'Delete'}
                              </button>
                            )}
                          </div>

                          {isMine ? (
                            <div className="rounded-xl bg-slate-50 py-2 text-center text-xs font-semibold text-slate-500">
                              {t.myClipWaiting}
                            </div>
                          ) : alreadyVoted || c.status !== 'pending' ? (
                            <div className="rounded-xl bg-emerald-50 py-2 text-center text-xs font-bold text-emerald-700">
                              {t.alreadyVoted}
                            </div>
                          ) : (
                            <div className="space-y-1.5">
                              <div className="grid grid-cols-2 gap-2">
                                <button
                                  disabled={!canSubmitReview}
                                  onClick={() => void handleVote(c.id, 'pass')}
                                  className="inline-flex items-center justify-center gap-1.5 rounded-none bg-emerald-600 btn-reflect-green py-2.5 text-[13px] font-extrabold text-white shadow-sm hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-500"
                                >
                                  <ThumbsUp className="h-3.5 w-3.5" />
                                  {t.votePass}
                                </button>
                                <button
                                  disabled={!canSubmitReview}
                                  onClick={() => void handleVote(c.id, 'reject')}
                                  className="inline-flex items-center justify-center gap-1.5 rounded-none border border-rose-200 bg-rose-50 py-2.5 text-[13px] font-bold text-rose-700 hover:bg-rose-100 disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400"
                                >
                                  <ThumbsDown className="h-3.5 w-3.5" />
                                  {t.voteReject}
                                </button>
                              </div>
                              <p className="text-center text-[11px] text-slate-500">
                                {!canSubmitReview
                                  ? u.watchHalfPrompt(watchedSec, requiredWatchSec)
                                  : u.consensusHint}
                              </p>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))}

              <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-center text-xs font-bold text-slate-600">
                {u.contestNextTeaser}
              </div>
            </div>
          );
        })()}

        {/* TAB 3: SOLOHOST DATA MARKET */}
        {tab === 'solohost' && (
          <div className="animate-rise space-y-4">
            <div>
              <h2 className="text-xl font-extrabold tracking-tight text-[#0F172A]">{t.solohostTitle}</h2>
              <p className="mt-1 text-sm leading-relaxed text-slate-600">{t.solohostSub}</p>
            </div>

            {/* 3-Tab Sub-Menu: 팩 구매 · 단건 구매 · API·개발자 */}
            <div className="grid grid-cols-3 gap-1 border border-slate-200 bg-white p-1 shadow-sm">
              {(
                [
                  ['packs', locale === 'ko' ? '📦 팩 구매' : '📦 Packs'],
                  ['single', locale === 'ko' ? '🎬 단건 구매' : '🎬 Single'],
                  ['api', locale === 'ko' ? '⚙️ API·샘플' : '⚙️ API'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setMarketSubTab(id)}
                  className={`rounded-none py-2 text-xs font-extrabold transition ${
                    marketSubTab === id
                      ? 'bg-emerald-600 btn-reflect-green text-white shadow-sm'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {marketSubTab === 'packs' && (
              <div className="space-y-4">
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs font-semibold text-emerald-800">
                  {u.poolBanner}
                </div>

                {/* Category Selector for 4 Pi Pack */}
                <div className="rounded-3xl border border-sky-200 bg-white p-5 shadow-sm">
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        ['kitchen_pour', u.catKitchen],
                        ['grasp_move', u.catGrasp],
                        ['zipper_pack', u.catZipper],
                      ] as const
                    ).map(([cat, label]) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setDatasetCategory(cat)}
                        className={`rounded-none px-2 py-2 text-xs font-bold transition ${
                          datasetCategory === cat
                            ? 'bg-sky-600 text-white shadow-sm'
                            : 'border border-slate-200 bg-slate-50 text-slate-600 hover:border-sky-300'
                        }`}
                      >
                        {label} ({soloHostData?.categoryCounts?.[cat] ?? 0})
                      </button>
                    ))}
                  </div>

                  {datasetCategory !== 'all' ? (
                    <div className="mt-4">
                      <div className="flex items-center justify-between">
                        <span className="rounded-full bg-sky-50 px-3 py-1 text-xs font-bold text-sky-700">
                          {u.catPackBadge(soloHostData?.verifiedCount ?? 0)}
                        </span>
                        <span className="text-sm font-extrabold text-[#0F172A]">
                          {DATASET_PACK.CATEGORY_PRICE_PI} Pi
                        </span>
                      </div>
                      <h3 className="mt-3 text-lg font-extrabold text-[#0F172A]">
                        {u.catPackTitle(datasetCategory)}
                      </h3>
                      <p className="mt-1 text-xs text-slate-500">{u.catPackSub}</p>

                      {soloHostData?.unlocked ? (
                        <button
                          type="button"
                          onClick={() => void handleDownloadJsonl(datasetCategory)}
                          className="mt-4 flex w-full items-center justify-center gap-2 rounded-none bg-sky-600 py-3 text-[15px] font-extrabold text-white shadow-sm hover:bg-sky-700"
                        >
                          <Download className="h-4 w-4" />
                          {u.downloadCatPack}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busyPay}
                          onClick={() => void handleBuyDatasetPack(datasetCategory, DATASET_PACK.CATEGORY_PRICE_PI)}
                          className="mt-4 w-full rounded-none bg-sky-600 py-3 text-[15px] font-extrabold text-white shadow-sm hover:bg-sky-700 disabled:opacity-50"
                        >
                          {u.buyCatPack(DATASET_PACK.CATEGORY_PRICE_PI)}
                        </button>
                      )}
                    </div>
                  ) : (
                    <p className="mt-3 text-center text-xs font-semibold text-slate-500">
                      {locale === 'ko'
                        ? '위에서 원하는 카테고리를 선택하면 4 Pi 팩을 바로 구매할 수 있습니다.'
                        : 'Select a category above to unlock a 4 Pi pack.'}
                    </p>
                  )}
                </div>

                {/* All-in-One Full Pack Card (10 Pi) */}
                <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-700">
                      {u.allPackBadge(soloHostData?.categoryCounts?.all ?? soloHostData?.verifiedCount ?? 0)}
                    </span>
                    <span className="text-sm font-extrabold text-[#0F172A]">{DATASET_PACK.PRICE_PI} Pi</span>
                  </div>
                  <h3 className="mt-3 text-lg font-extrabold text-[#0F172A]">{u.allPackTitle}</h3>
                  <p className="mt-1 text-xs text-slate-500">{u.allPackSub}</p>

                  {soloHostData?.unlocked ? (
                    <div className="mt-3 space-y-2">
                      <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-700">
                        <ShieldCheck className="h-4 w-4 shrink-0" />
                        <span>{t.datasetUnlocked}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDownloadJsonl('all')}
                        className="flex w-full items-center justify-center gap-1.5 rounded-none bg-emerald-600 btn-reflect-green py-3 text-[15px] font-extrabold text-white"
                      >
                        <Download className="h-4 w-4" />
                        {u.downloadAllJsonl}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleBuyDatasetPack('om1_verified_all', DATASET_PACK.PRICE_PI)}
                      disabled={busyPay}
                      className="mt-4 w-full rounded-none bg-emerald-600 btn-reflect-green py-3 text-[15px] font-extrabold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
                    >
                      {t.buyDatasetPack}
                    </button>
                  )}
                </div>
              </div>
            )}

            {marketSubTab === 'single' && (
              <div className="space-y-4">
                <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                  {(
                    [
                      ['all', u.catAll],
                      ['kitchen_pour', u.catKitchen],
                      ['grasp_move', u.catGrasp],
                      ['zipper_pack', u.catZipper],
                    ] as const
                  ).map(([cat, label]) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setDatasetCategory(cat)}
                      className={`shrink-0 rounded-none px-3.5 py-2 text-xs font-bold transition ${
                        datasetCategory === cat
                          ? 'bg-sky-600 text-white shadow-sm'
                          : 'border border-slate-200 bg-white text-slate-600 hover:border-sky-300'
                      }`}
                    >
                      {label} ({soloHostData?.categoryCounts?.[cat] ?? 0})
                    </button>
                  ))}
                </div>

                <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-extrabold text-[#0F172A]">{u.singleClipTitle}</h3>
                    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-extrabold text-emerald-700">
                      {DATASET_PACK.SINGLE_CLIP_PRICE_PI} π / 1
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">{u.singleClipSub(DATASET_PACK.SINGLE_CLIP_PRICE_PI)}</p>
                  {(soloHostData?.clipCatalog?.length ?? 0) === 0 ? (
                    <p className="mt-4 rounded-xl bg-slate-50 py-6 text-center text-xs font-medium text-slate-500">
                      {t.emptyClips}
                    </p>
                  ) : (
                    <div className="mt-3 space-y-2">
                      {soloHostData?.clipCatalog?.slice(0, 10).map((c) => (
                        <div
                          key={c.id}
                          className="flex items-center justify-between gap-2 rounded-2xl border border-slate-100 bg-slate-50 px-3 py-2.5"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-bold text-[#0F172A]">{c.title}</p>
                            <p className="text-[11px] text-slate-500">
                              {c.durationSec}s · {c.qualityScore}{u.scoreUnit}
                            </p>
                          </div>
                          {c.unlocked ? (
                            <button
                              type="button"
                              onClick={() => void handleDownloadJsonl(datasetCategory, c.id)}
                              className="shrink-0 rounded-none bg-emerald-600 btn-reflect-green px-3 py-1.5 text-xs font-extrabold text-white hover:bg-emerald-700"
                            >
                              {u.downloadSingleClip}
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={busyPay}
                              onClick={() => void handleBuySingleClip(c.id)}
                              className="shrink-0 rounded-none border border-sky-300 bg-white px-3 py-1.5 text-xs font-extrabold text-sky-700 hover:bg-sky-50 disabled:opacity-50"
                            >
                              {u.buySingleClip(DATASET_PACK.SINGLE_CLIP_PRICE_PI)}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {marketSubTab === 'api' && (
              <div className="space-y-4">
                <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                  <h3 className="text-sm font-extrabold text-[#0F172A]">Action Trace JSONL API (OM1-compatible)</h3>
                  <div className="mt-3 flex gap-2">
                    <button
                      onClick={() => {
                        void navigator.clipboard?.writeText(soloHostApiUrl);
                        setCopiedApi(true);
                        setTimeout(() => setCopiedApi(false), 1800);
                      }}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-none border border-slate-200 bg-slate-50 py-2.5 text-[13px] font-bold text-[#0F172A]"
                    >
                      <ClipboardCopy className="h-3.5 w-3.5 text-sky-600" />
                      {copiedApi ? t.solohostCopied : t.solohostCopyApi}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDownloadJsonl(datasetCategory)}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-none border border-emerald-200 bg-emerald-50 py-2.5 text-[13px] font-bold text-emerald-700"
                    >
                      <Download className="h-3.5 w-3.5" />
                      {soloHostData?.unlocked ? u.downloadAllJsonl : u.downloadSample2}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPassSubTab('order');
                      setTab('pass');
                    }}
                    className="mt-2.5 w-full rounded-none border border-slate-200 bg-slate-50 py-2.5 text-xs font-bold text-sky-700 hover:bg-sky-50"
                  >
                    {t.requestCustomData}
                  </button>
                </div>

                <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="mb-2 text-xs font-bold text-slate-600">{t.solohostPreviewTitle} (JSONL)</div>
                  <pre className="max-h-60 overflow-auto rounded-2xl bg-slate-900 p-3 font-mono text-[11px] leading-relaxed text-emerald-300">
                    {JSON.stringify(soloHostData?.records?.slice(0, 2) ?? [], null, 2)}
                  </pre>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 4: PRO PASS, MY STATS & CUSTOM MISSION BOUNTY */}
        {tab === 'pass' && (
          <div className="animate-rise space-y-4">
            {/* 3-Tab Sub-Menu: 플러스 · 촬영 의뢰 · 내 적립 */}
            <div className="grid grid-cols-3 gap-1 border border-slate-200 bg-white p-1 shadow-sm">
              {(
                [
                  ['plus', locale === 'ko' ? '👑 플러스' : '👑 Plus'],
                  ['order', locale === 'ko' ? '🎬 촬영 의뢰' : '🎬 Order'],
                  ['stats', locale === 'ko' ? '📊 내 적립' : '📊 My TK'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setPassSubTab(id)}
                  className={`rounded-none py-2.5 text-[13px] font-extrabold transition ${
                    passSubTab === id
                      ? 'bg-emerald-600 btn-reflect-green text-white shadow-sm'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {passSubTab === 'stats' && (() => {
              const settledVotes = user
                ? clips.filter((c) => c.votedBy[user.uid] && (c.status === 'verified' || c.status === 'rejected'))
                : [];
              const matchedVotes = user
                ? settledVotes.filter(
                    (c) =>
                      (c.votedBy[user.uid] === 'pass' && c.status === 'verified') ||
                      (c.votedBy[user.uid] === 'reject' && c.status === 'rejected'),
                  ).length
                : 0;
              const accuracy = settledVotes.length > 0 ? Math.round((matchedVotes / settledVotes.length) * 100) : null;
              return (
                <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <div className="flex items-center gap-3">
                      <span className="inline-flex items-center gap-1 text-amber-600">
                        <Flame className="h-4 w-4" />
                        {user?.streakDays ?? 0}{t.daysUnit}
                      </span>
                      <span className="inline-flex items-center gap-1 text-emerald-700">
                        <Sparkles className="h-4 w-4" />
                        {user?.apPoints ?? 0} TK (≈{((user?.apPoints ?? 0) / 100).toFixed(2)} Pi)
                      </span>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-1 text-[11px] font-extrabold ${
                        isPro ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {isPro ? t.proActive : `${t.freeTier} · ${dailyFreeLeft}`}
                    </span>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 text-xs">
                    <div>
                      <span className="text-slate-500">{t.reviewAccuracyLabel}: </span>
                      <strong className="text-emerald-600">{accuracy !== null ? `${accuracy}%` : '--'}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">{t.reviewCountLabel}: </span>
                      <strong className="text-sky-600">{user?.reviewsDone ?? 0}</strong>
                    </div>
                  </div>
                  <p className="mt-2.5 border-t border-slate-100 pt-2 text-[11px] leading-relaxed text-slate-500">
                    {u.settlementPolicy}{' '}
                    <button
                      type="button"
                      onClick={() => setInfoModal('rewards')}
                      className="font-bold text-emerald-700 underline underline-offset-2"
                    >
                      {u.seeExampleLink}
                    </button>
                  </p>
                </div>
              );
            })()}

            {/* 30-Day Plus Pass Card */}
            {passSubTab === 'plus' && (
            <div className="rounded-3xl border border-amber-200 bg-[#FFFBEB] p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Award className="h-5 w-5 text-amber-600" />
                  <h2 className="text-lg font-extrabold text-[#0F172A]">{t.passTitle}</h2>
                </div>
                <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-extrabold text-amber-800">
                  {t.passPriceBadge}
                </span>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{t.passSub}</p>

              <ul className="mt-3.5 space-y-2">
                {t.passBenefits.map((b, i) => (
                  <li key={i} className="flex items-center gap-2 text-sm font-medium text-[#0F172A]">
                    <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>

              <button
                onClick={() => void handleBuyProPass()}
                disabled={busyPay}
                className="mt-5 w-full rounded-none bg-[#0F172A] py-4 text-sm font-extrabold text-white shadow-sm transition hover:bg-slate-800 active:scale-[0.99] disabled:opacity-50"
              >
                {isPro ? t.proExtend : t.buyProPass}
              </button>
            </div>
            )}

            {/* Commission Custom Mission */}
            {passSubTab === 'order' && (
            <form
              onSubmit={(e) => void handleLaunchBounty(e)}
              className="space-y-3.5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex items-center gap-2">
                <PlusCircle className="h-5 w-5 text-sky-600" />
                <h3 className="text-base font-extrabold text-[#0F172A]">{t.bountyTitle}</h3>
              </div>
              <p className="text-sm text-slate-600">{t.bountySub}</p>

              <input
                type="text"
                required
                value={bountyTitle}
                onChange={(e) => setBountyTitle(e.target.value)}
                placeholder={t.bountyInputTitle}
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm text-[#0F172A] placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:outline-none"
              />
              <input
                type="text"
                required
                value={bountyInstr}
                onChange={(e) => setBountyInstr(e.target.value)}
                placeholder={t.bountyInputInstr}
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm text-[#0F172A] placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:outline-none"
              />

              <div className="flex gap-2">
                {(['egocentric_hand', 'static_third_person'] as const).map((vp) => (
                  <button
                    type="button"
                    key={vp}
                    onClick={() => setBountyVp(vp)}
                    className={`flex-1 rounded-none py-2.5 text-xs font-bold transition ${
                      bountyVp === vp
                        ? 'border border-sky-500 bg-sky-50 text-sky-700'
                        : 'border border-slate-200 bg-slate-50 text-slate-600'
                    }`}
                  >
                    {formatViewpoint(vp, t)}
                  </button>
                ))}
              </div>

              <div>
                <p className="mb-1.5 text-xs font-bold text-slate-600">{t.bountyBudgetLabel}</p>
                <div className="grid grid-cols-4 gap-2">
                  {MISSION_BOUNTY_TIERS.map(({ pi, targetCount, tier }) => (
                    <button
                      type="button"
                      key={pi}
                      onClick={() => setBountyPi(pi)}
                      className={`flex flex-col items-center rounded-none px-1 py-2 transition ${
                        bountyPi === pi
                          ? 'border border-amber-400 bg-amber-50 text-amber-800'
                          : 'border border-slate-200 bg-slate-50 text-slate-600'
                      }`}
                    >
                      <span className="text-xs font-extrabold">{pi} π</span>
                      <span className="mt-0.5 text-[10px] font-semibold opacity-85">
                        {u.bountyTierSub(targetCount, tier)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                disabled={busyPay}
                className="w-full rounded-none bg-emerald-600 btn-reflect-green py-3 text-[15px] font-extrabold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
              >
                {t.bountySubmitWithPi(bountyPi)}
              </button>
            </form>
            )}

            {/* 내 의뢰함 (내가 올린 커스텀 Pi 의뢰 현황 + 0 Pi JSONL 다운로드) */}
            {passSubTab === 'order' && user && (() => {
              const myBounties = missions.filter(
                (m) =>
                  m.kind === 'custom_bounty' &&
                  (m.creatorUid === user.uid ||
                    (m.creatorName && m.creatorName.toLowerCase() === user.username.toLowerCase()))
              );
              return (
                <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-extrabold text-[#0F172A]">
                      {locale === 'ko' ? '내 의뢰함' : 'My Commissioned Bounties'}
                    </h3>
                    <span className="rounded-full bg-sky-50 px-2.5 py-0.5 text-[11px] font-bold text-sky-700">
                      {myBounties.length}{locale === 'ko' ? '건' : ''}
                    </span>
                  </div>
                  {myBounties.length === 0 ? (
                    <p className="mt-2 text-xs text-slate-500">
                      {locale === 'ko'
                        ? '아직 등록한 Pi 의뢰가 없습니다. 위에서 의뢰를 등록하면 수집 현황과 무료(0 Pi) JSONL 다운로드를 이곳에서 바로 이용할 수 있습니다.'
                        : 'No custom bounties yet. Commission a mission above to track progress and download verified JSONL here for 0 Pi.'}
                    </p>
                  ) : (
                    <div className="mt-3 space-y-2.5">
                      {myBounties.map((m) => {
                        const titleText = pickLocalized(m.title, locale);
                        const verifiedForMission = clips.filter(
                          (c) => c.missionId === m.id && c.status === 'verified'
                        ).length;
                        const collected = Math.max(m.completedCount ?? 0, verifiedForMission);
                        const target = Math.max(1, m.targetCount ?? 1);
                        const pct = Math.min(100, Math.round((collected / target) * 100));
                        return (
                          <div
                            key={m.id}
                            className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="truncate text-sm font-bold text-[#0F172A]">{titleText}</p>
                                <p className="mt-0.5 text-[11px] text-slate-500">
                                  {m.bountyPi} π · {collected}/{target}{' '}
                                  {locale === 'ko' ? '건 합의 완료' : 'verified'} ({pct}%)
                                </p>
                              </div>
                              <span
                                className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                  collected >= target
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : 'bg-amber-100 text-amber-700'
                                }`}
                              >
                                {collected >= target
                                  ? locale === 'ko'
                                    ? '완료'
                                    : 'Done'
                                  : locale === 'ko'
                                    ? '수집 중'
                                    : 'Active'}
                              </span>
                            </div>
                            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                              <div
                                className="h-full rounded-full bg-emerald-500 transition-all"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <div className="mt-2.5 flex items-center justify-between gap-2">
                              <span className="text-[11px] text-slate-500">
                                {locale === 'ko' ? '의뢰자 전용 0 Pi 다운로드' : 'Requester 0 Pi Export'}
                              </span>
                              <button
                                type="button"
                                disabled={collected === 0}
                                onClick={() => void handleDownloadJsonl('all', undefined, m.id)}
                                className="inline-flex items-center gap-1 rounded-none border border-emerald-600 bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:border-slate-200 disabled:bg-slate-200 disabled:text-slate-400"
                              >
                                <Download className="h-3 w-3" />
                                {locale === 'ko' ? 'JSONL 받기' : 'Download JSONL'}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Recent Ledger */}
            {passSubTab === 'stats' && ledger.length > 0 && (
              <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                <h3 className="mb-2.5 text-xs font-bold text-slate-600">{t.ledgerTitle}</h3>
                <div className="space-y-2">
                  {ledger.slice(0, 6).map((row) => (
                    <div key={row.id} className="flex items-center justify-between text-xs">
                      <span className="truncate text-slate-600">{row.memo}</span>
                      <span className="shrink-0 font-bold text-emerald-700">
                        {row.amountPi !== 0 ? `${row.amountPi} π` : `+${row.amountAp} TK`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-center gap-5 pt-2 text-xs font-medium text-slate-500">
              <button type="button" onClick={() => setInfoModal('rewards')} className="hover:text-[#0F172A]">
                {locale === 'ko' ? '보상 기준' : 'Rewards Guide'}
              </button>
              <button type="button" onClick={() => setInfoModal('privacy')} className="hover:text-[#0F172A]">
                {t.privacyLink}
              </button>
              <button type="button" onClick={() => setInfoModal('terms')} className="hover:text-[#0F172A]">
                {t.termsLink}
              </button>
            </div>
          </div>
        )}
      </main>

      {/* Capture / Upload Drawer Modal */}
      {activeMission && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl border-t border-slate-200 bg-white p-5 pb-10 text-[#0F172A] shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="text-xs font-bold text-emerald-700">
                  {formatKind(activeMission.kind, t)}
                </span>
                <h3 className="text-lg font-extrabold text-[#0F172A]">{pickLocalized(activeMission.title, locale)}</h3>
              </div>
              <button
                onClick={closeCaptureModal}
                className="rounded-full bg-slate-100 p-2 text-slate-500 hover:bg-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!latestClip ? (
              <div className="mt-4 space-y-3.5">
                {/* 3-Step Visual Stepper */}
                <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-slate-100 p-1.5 text-center text-xs font-bold">
                  <div className="rounded-xl bg-emerald-600 py-1.5 text-white">{u.stepCam}</div>
                  <div
                    className={`rounded-xl py-1.5 ${
                      videoSelectedName ? 'bg-emerald-600 text-white' : 'bg-white text-sky-700 shadow-sm'
                    }`}
                  >
                    {u.stepShoot} {videoSelectedName ? '✓' : ''}
                  </div>
                  <div
                    className={`rounded-xl py-1.5 ${
                      analyzing
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : videoSelectedName && consentChecked
                          ? 'bg-white text-emerald-700 shadow-sm'
                          : 'text-slate-400'
                    }`}
                  >
                    {u.stepSubmit}
                  </div>
                </div>

                {analyzing && (
                  <div className="flex items-center gap-2.5 rounded-2xl border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-[13px] font-extrabold text-emerald-800">
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin text-emerald-600" />
                    <span>
                      {submitStage === 'paying'
                        ? locale === 'ko'
                          ? '1/3 대회 참가비 1 Pi 결제 중...'
                          : '1/3 Paying 1 Pi entry fee...'
                        : submitStage === 'uploading'
                          ? locale === 'ko'
                            ? '영상 파일 업로드 중...'
                            : 'Uploading video...'
                          : locale === 'ko'
                            ? 'AI 동작 분석 및 제출 중... (약 3~8초)'
                            : 'Analyzing motion & submitting...'}
                    </span>
                  </div>
                )}

                {submitError && (
                  <div className="rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-700">
                    {submitError}
                  </div>
                )}

                {camOpen ? (
                  <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
                    {u.camRuleShort}
                  </p>
                ) : (
                  <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5">
                    <div className="mb-1.5 text-xs font-extrabold text-amber-900">{t.uploadTitle}</div>
                    <ul className="space-y-1.5 text-xs font-medium leading-relaxed text-slate-700">
                      <li>1. {t.ruleNoCut}</li>
                      <li>2. {t.ruleViewpoint}</li>
                      <li>3. {t.rulePrivacy}</li>
                    </ul>
                    <p className="mt-2 border-t border-amber-200/70 pt-2 text-[11px] text-amber-800">
                      {u.nonMedicalNotice}
                    </p>
                  </div>
                )}

                {!camOpen && (
                  <div className="flex gap-2">
                    {(['egocentric_hand', 'static_third_person'] as const).map((vp) => (
                      <button
                        type="button"
                        key={vp}
                        onClick={() => {
                          setViewpoint(vp);
                          setFacing(vp === 'egocentric_hand' ? 'user' : 'environment');
                        }}
                        className={`flex-1 rounded-lg py-2.5 text-[13px] font-bold transition ${
                          viewpoint === vp
                            ? 'border-2 border-sky-600 bg-sky-50 text-sky-800'
                            : 'border border-slate-200 bg-white text-slate-600'
                        }`}
                      >
                        {formatViewpoint(vp, t)}
                      </button>
                    ))}
                  </div>
                )}

                {camOpen && (
                  <div className="space-y-3 rounded-3xl bg-[#0F172A] p-3 shadow-lg">
                    {/* 상단 전용 컨트롤 바: 영상 안 가리고 절대 2줄 안 꺾임 */}
                    <div className="flex items-center justify-between gap-2 px-1">
                      <span
                        className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 font-mono text-xs font-extrabold ${
                          recording
                            ? 'bg-rose-600 text-white'
                            : countdownSec !== null
                              ? 'bg-amber-500 text-white'
                              : 'bg-slate-800 text-emerald-300'
                        }`}
                      >
                        {recording
                          ? `● REC ${recSec}s / ${CLIP_RULES.RECOMMENDED_MAX_SEC}s`
                          : countdownSec !== null
                            ? u.countdownStartsIn(countdownSec)
                            : timerSec === 0
                              ? (locale === 'ko' ? `즉시 → ${CLIP_RULES.RECOMMENDED_MAX_SEC}s` : `0s → ${CLIP_RULES.RECOMMENDED_MAX_SEC}s`)
                              : `${timerSec}s → ${CLIP_RULES.RECOMMENDED_MAX_SEC}s`}
                      </span>
                      <div className="flex shrink-0 items-center gap-1">
                        {!recording && countdownSec === null && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                setTimerSec((prev) => (prev === 3 ? 5 : prev === 5 ? 10 : prev === 10 ? 0 : 3))
                              }
                              className="shrink-0 whitespace-nowrap rounded-full bg-slate-800 px-2 py-1 text-[11px] font-bold text-amber-300 hover:bg-slate-700"
                            >
                              ⏱️ {timerSec === 0 ? (locale === 'ko' ? '즉시' : '0s') : `${timerSec}s`}
                            </button>
                            <button
                              type="button"
                              onClick={() => setShowGrid((prev) => !prev)}
                              className={`shrink-0 whitespace-nowrap rounded-full px-2 py-1 text-[11px] font-bold ${
                                showGrid ? 'bg-emerald-500/25 text-emerald-200' : 'bg-slate-800 text-slate-400'
                              }`}
                            >
                              ⊞
                            </button>
                            <button
                              type="button"
                              onClick={() => void startInAppCamera(facing, !muteAudio)}
                              className={`inline-flex items-center gap-0.5 whitespace-nowrap rounded-full px-2 py-1 text-[11px] font-bold ${
                                muteAudio
                                  ? 'bg-slate-800 text-emerald-300'
                                  : 'bg-amber-500/20 text-amber-200'
                              }`}
                            >
                              {muteAudio ? <VolumeX className="h-3 w-3" /> : <Volume2 className="h-3 w-3" />}
                              {locale === 'ko' ? (muteAudio ? '무음' : '소리') : muteAudio ? 'Mute' : 'Mic'}
                            </button>
                            <button
                              type="button"
                              onClick={() => void startInAppCamera(facing === 'environment' ? 'user' : 'environment')}
                              className="shrink-0 whitespace-nowrap rounded-full bg-slate-800 px-2 py-1 text-[11px] font-bold text-white hover:bg-slate-700"
                            >
                              🔄 {facing === 'environment' ? u.switchSelfie : u.switchRear}
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={stopInAppCamera}
                          className="shrink-0 whitespace-nowrap rounded-full bg-slate-800 px-2.5 py-1 text-[11px] font-bold text-slate-200 hover:bg-slate-700"
                        >
                          ✕
                        </button>
                      </div>
                    </div>

                    {/* 꽉 찬 뷰파인더 (검은 여백 없음 · 녹화 중 화면 터치로 즉시 종료 가능) */}
                    <div
                      onClick={() => {
                        if (recording) toggleRecording();
                      }}
                      className={`relative overflow-hidden rounded-2xl bg-black ${recording ? 'cursor-pointer' : ''}`}
                    >
                      <video
                        ref={liveVideoRef}
                        playsInline
                        muted
                        autoPlay
                        className="block h-[56vh] min-h-[420px] w-full bg-black object-cover"
                      />

                      {countdownSec !== null && (
                        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-black/45">
                          <span className="text-6xl font-black text-white drop-shadow-lg">{countdownSec}</span>
                          <span className="mt-2 rounded-full bg-black/70 px-3 py-1 text-xs font-bold text-emerald-300">
                            {u.countdownPose}
                          </span>
                        </div>
                      )}

                      {showGrid && (
                        <div className="pointer-events-none absolute inset-0">
                          <div className="absolute inset-y-0 left-1/3 w-px bg-white/25" />
                          <div className="absolute inset-y-0 left-2/3 w-px bg-white/25" />
                          <div className="absolute inset-x-0 top-1/3 h-px bg-white/25" />
                          <div className="absolute inset-x-0 top-2/3 h-px bg-white/25" />
                        </div>
                      )}

                      <div className="pointer-events-none absolute inset-3 rounded-xl border border-dashed border-emerald-400/70" />
                      <div className="pointer-events-none absolute bottom-2.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/70 px-3 py-1 text-xs font-semibold text-white">
                        {recording
                          ? locale === 'ko'
                            ? '화면 터치 또는 아래 버튼으로 촬영 종료'
                            : 'Tap screen or button below to finish'
                          : u.frameGuide}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={toggleRecording}
                      className={`w-full rounded-lg py-3 text-[15px] font-extrabold shadow-sm transition active:scale-[0.99] ${
                        recording
                          ? 'bg-rose-600 text-white'
                          : countdownSec !== null
                            ? 'bg-amber-500 text-white'
                            : 'bg-emerald-500 text-white hover:bg-emerald-600'
                      }`}
                    >
                      {recording
                        ? u.stopRecBtn(recSec)
                        : countdownSec !== null
                          ? u.cancelCountdownBtn(countdownSec)
                          : u.startHandsFreeBtn}
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-2">
                  {!camOpen && (activeMission.kind === 'robot_edge' || activeMission.kind === 'custom_bounty') && (
                    <div className="rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-[11px] leading-snug text-sky-900">
                      <p className="font-extrabold">
                        {locale === 'ko'
                          ? `🎯 고품질 촬영 기준 적용 (AI ${CLIP_RULES.PRO_MIN_QUALITY_SCORE}점+ 통과)`
                          : `🎯 Pro Capture Standard (AI ${CLIP_RULES.PRO_MIN_QUALITY_SCORE}+ required)`}
                      </p>
                      <p className="mt-0.5 text-sky-800">
                        {locale === 'ko'
                          ? '① 카메라 안정 고정 · ② 손과 사물이 화면 안에 선명히 유지 · ③ 밝은 조명 & 흔들림 최소화'
                          : '① Steady camera mount · ② Hands & object stay clearly in frame · ③ Clear lighting & minimal shake'}
                      </p>
                    </div>
                  )}
                  {!camOpen && (
                    <div className="flex flex-wrap items-center justify-center gap-1.5 pb-0.5 text-[11px] font-bold">
                      <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-emerald-700">
                        {locale === 'ko' ? '✋ 한 손 촬영 OK' : '✋ One-hand OK'}
                      </span>
                      <span className="rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-sky-700">
                        {locale === 'ko' ? '👥 친구·가족 촬영 OK' : '👥 Friend can film'}
                      </span>
                      <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-amber-800">
                        {locale === 'ko' ? '⏱️ 3·5·10초 타이머' : '⏱️ 3/5/10s Timer'}
                      </span>
                    </div>
                  )}
                  {!camOpen && (
                    <button
                      type="button"
                      onClick={() => void startInAppCamera()}
                      className="flex items-center justify-center gap-2 rounded-lg bg-emerald-600 py-3 text-[15px] font-extrabold text-white shadow-sm hover:bg-emerald-700"
                    >
                      <Video className="h-4 w-4" />
                      {t.recordOneTake}
                    </button>
                  )}

                  {/* 콘테스트(Moonwalk 등)는 AI 생성 영상 파일 업로드 원천 차단을 위해 인앱 실시간 카메라 촬영 전용 */}
                  {activeMission.id === CONTEST.ID ? (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-center text-[11px] font-bold text-amber-800">
                      {locale === 'ko'
                        ? '🎥 콘테스트 공정성 보호: AI 생성 영상 방지를 위해 인앱 실시간 카메라 촬영만 허용됩니다.'
                        : '🎥 Contest Fair-Play: Live in-app camera recording only (album upload disabled to block AI-generated videos).'}
                    </div>
                  ) : (
                    <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 py-3.5 text-xs font-bold text-slate-700 hover:bg-slate-100">
                      <input
                        type="file"
                        accept="video/*"
                        onChange={(e) => void handleVideoPick(e)}
                        className="sr-only"
                      />
                      <Upload className="h-4 w-4 text-sky-600" />
                      <span>{videoSelectedName ? `${videoSelectedName} (${durationSec}s)` : t.selectVideo}</span>
                    </label>
                  )}

                  {DEMO_MODE_ALLOWED && (
                    <button
                      type="button"
                      onClick={handleUseSampleClip}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white py-2 text-xs font-semibold text-slate-600"
                    >
                      <Film className="h-3.5 w-3.5 text-emerald-600" />
                      {t.useSampleDemo}
                    </button>
                  )}
                </div>

                {(previewVideoUrl || thumbUrl) && (
                  <div className="space-y-2">
                    {previewVideoUrl ? (
                      <video
                        controls
                        playsInline
                        preload="metadata"
                        poster={thumbUrl ?? undefined}
                        src={previewVideoUrl}
                        className="mx-auto block h-auto max-h-[280px] w-auto max-w-full rounded-2xl border border-slate-200 bg-black"
                      />
                    ) : (
                      thumbUrl && (
                        <img
                          src={thumbUrl}
                          alt="Preview"
                          className="mx-auto block h-auto max-h-[280px] w-auto max-w-full rounded-2xl border border-slate-200 bg-slate-100"
                        />
                      )
                    )}
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={analyzing}
                        onClick={() => {
                          setSelectedVideoFile(null);
                          setVideoSelectedName(null);
                          setThumbUrl(null);
                          setFrameSamples([]);
                          setVideoMetrics(null);
                          setSubmitError(null);
                          void startInAppCamera();
                        }}
                        className="flex items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 py-2.5 text-xs font-extrabold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                      >
                        <Video className="h-3.5 w-3.5" />
                        {locale === 'ko' ? '다시 찍기' : 'Re-shoot'}
                      </button>
                      <button
                        type="button"
                        disabled={analyzing}
                        onClick={() => {
                          setSelectedVideoFile(null);
                          setVideoSelectedName(null);
                          setThumbUrl(null);
                          setFrameSamples([]);
                          setVideoMetrics(null);
                          setSubmitError(null);
                        }}
                        className="flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 py-2.5 text-xs font-extrabold text-rose-600 hover:bg-rose-100 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {locale === 'ko' ? '영상 삭제' : 'Remove'}
                      </button>
                    </div>
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    {u.clipTitleLabel}
                    {activeMission.id === 'm-desk-reset' && <span className="ml-1 text-rose-600">*</span>}
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    value={clipTitle}
                    onChange={(e) => setClipTitle(e.target.value)}
                    placeholder={u.clipTitlePlaceholder}
                    className="w-full rounded-none border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm text-[#0F172A] placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:outline-none"
                  />
                </div>

                <label className="flex items-start gap-2 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    checked={consentChecked}
                    onChange={(e) => setConsentChecked(e.target.checked)}
                    className="mt-0.5 accent-emerald-600"
                  />
                  <span>{t.consentLicense}</span>
                </label>

                <button
                  type="button"
                  onClick={() => void handleSubmitClip()}
                  disabled={analyzing || !videoSelectedName}
                  className={`flex w-full items-center justify-center gap-2 rounded-lg py-3 text-[15px] font-extrabold text-white shadow-sm ${
                    analyzing
                      ? 'bg-emerald-600 opacity-85'
                      : 'bg-emerald-600 disabled:bg-slate-200 disabled:text-slate-400'
                  }`}
                >
                  {analyzing && <Loader2 className="h-4 w-4 animate-spin" />}
                  {analyzing
                    ? submitStage === 'paying'
                      ? locale === 'ko'
                        ? '1 Pi 결제 진행 중...'
                        : 'Paying 1 Pi...'
                      : submitStage === 'uploading'
                        ? locale === 'ko'
                          ? '영상 업로드 중...'
                          : 'Uploading...'
                        : t.analyzing
                    : activeMission.id === CONTEST.ID &&
                        !ledger.some((e) => e.memo.startsWith(`contest:${CONTEST.ID}:`))
                      ? u.contestJoinBtn
                      : t.analyzeSubmit}
                </button>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                <div
                  className={`flex items-center justify-between rounded-2xl border p-3.5 ${
                    latestClip.status === 'rejected'
                      ? 'border-rose-200 bg-rose-50'
                      : 'border-emerald-200 bg-emerald-50'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <Activity
                      className={`h-4 w-4 ${latestClip.status === 'rejected' ? 'text-rose-600' : 'text-emerald-600'}`}
                    />
                    <span
                      className={`text-xs font-bold ${latestClip.status === 'rejected' ? 'text-rose-700' : 'text-emerald-700'}`}
                    >
                      {t.qualityScore}
                    </span>
                  </div>
                  <span
                    className={`text-lg font-black ${latestClip.status === 'rejected' ? 'text-rose-700' : 'text-emerald-700'}`}
                  >
                    {latestClip.aiQualityScore} / 100
                  </span>
                </div>

                <p
                  className={`rounded-2xl p-3.5 text-sm leading-relaxed ${
                    latestClip.status === 'rejected'
                      ? 'border border-rose-200 bg-rose-50 text-rose-700'
                      : 'border border-sky-200 bg-sky-50 text-sky-800'
                  }`}
                >
                  {latestClip.status === 'rejected'
                    ? t.clipRejectedQuality
                    : t.clipPendingReward.replace('{ap}', String(latestClip.rewardAp ?? 0))}
                </p>

                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
                  <div className="mb-1 text-xs font-bold text-slate-500">{t.actionTraceTitle}</div>
                  <div className="space-y-1 font-mono text-xs text-slate-700">
                    {latestClip.actionSegments.map((s, idx) => (
                      <div key={idx} className="flex justify-between">
                        <span>{s.t}</span>
                        <span>{s.action}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-3.5 text-xs text-slate-700">
                  <div className="font-bold text-emerald-700">{t.coachingTipTitle}</div>
                  <p className="mt-1">{latestClip.coachingTip}</p>
                </div>

                <button
                  onClick={() => {
                    setActiveMission(null);
                    setTab('feed');
                  }}
                  className="w-full rounded-lg bg-emerald-600 py-3 text-[15px] font-extrabold text-white"
                >
                  {t.navFeed} →
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 풀스크린 쇼츠 & 자동 넘김 검수 플레이어 모달 */}
      {activeFeedClip && (() => {
        const c = activeFeedClip;
        const alreadyVoted = Boolean(user && c.votedBy[user.uid]);
        const isMine = isOwnClip(c);
        const watchedSec = watchedSecondsByClip[c.id] ?? 0;
        const requiredWatchSec = Math.max(3, Math.ceil((c.durationSec || 6) / 2));
        const canSubmitReview = !c.videoUrl || watchedSec >= requiredWatchSec;
        const { displayTitle, displayTip } = getLocalizedClipText(c);
        const hasPrev = activeFeedIndex > 0;
        const hasNext = activeFeedIndex < filteredClips.length - 1;
        const slideToClip = (targetId: string, dir: 'up' | 'down') => {
          setPlayerDragging(false);
          setPlayerDragY(dir === 'up' ? -320 : 320);
          window.setTimeout(() => {
            setPlayerDragging(true);
            setActiveFeedClipId(targetId);
            setPlayerDragY(dir === 'up' ? 140 : -140);
            window.requestAnimationFrame(() => {
              window.requestAnimationFrame(() => {
                setPlayerDragging(false);
                setPlayerDragY(0);
              });
            });
          }, 160);
        };
        const goNextClip = () => {
          if (hasNext) slideToClip(filteredClips[activeFeedIndex + 1].id, 'up');
          else setActiveFeedClipId(null);
        };
        const goPrevClip = () => {
          if (hasPrev) slideToClip(filteredClips[activeFeedIndex - 1].id, 'down');
        };
        const voteAndNext = async (decision: 'pass' | 'reject') => {
          await handleVote(c.id, decision);
          if (hasNext) slideToClip(filteredClips[activeFeedIndex + 1].id, 'up');
        };
        const handlePlayerTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
          const target = e.target as HTMLElement | null;
          if (target?.closest('button, input, a')) return;
          const touch = e.touches[0];
          if (!touch) return;
          playerTouchStartYRef.current = touch.clientY;
          playerTouchStartXRef.current = touch.clientX;
          setPlayerDragging(true);
        };
        const handlePlayerTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
          const startY = playerTouchStartYRef.current;
          const startX = playerTouchStartXRef.current;
          if (startY === null || startX === null) return;
          const touch = e.touches[0];
          if (!touch) return;
          const rawDy = touch.clientY - startY;
          const dx = Math.abs(touch.clientX - startX);
          if (Math.abs(rawDy) < dx) return;
          const damped =
            (rawDy < 0 && !hasNext) || (rawDy > 0 && !hasPrev)
              ? rawDy * 0.25
              : Math.max(-240, Math.min(240, rawDy));
          setPlayerDragY(damped);
        };
        const handlePlayerTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
          const startY = playerTouchStartYRef.current;
          const startX = playerTouchStartXRef.current;
          playerTouchStartYRef.current = null;
          playerTouchStartXRef.current = null;
          setPlayerDragging(false);
          if (startY === null || startX === null) {
            setPlayerDragY(0);
            return;
          }
          const touch = e.changedTouches[0];
          if (!touch) {
            setPlayerDragY(0);
            return;
          }
          const deltaY = startY - touch.clientY;
          const deltaX = Math.abs(startX - touch.clientX);
          if (Math.abs(deltaY) > 55 && Math.abs(deltaY) > deltaX) {
            if (deltaY > 0 && hasNext) {
              slideToClip(filteredClips[activeFeedIndex + 1].id, 'up');
              return;
            }
            if (deltaY < 0 && hasPrev) {
              slideToClip(filteredClips[activeFeedIndex - 1].id, 'down');
              return;
            }
          }
          setPlayerDragY(0);
        };
        const handlePlayerWheel = (e: React.WheelEvent<HTMLDivElement>) => {
          const now = Date.now();
          if (now - playerWheelLockRef.current < 450) return;
          if (Math.abs(e.deltaY) < 30) return;
          playerWheelLockRef.current = now;
          if (e.deltaY > 0 && hasNext) slideToClip(filteredClips[activeFeedIndex + 1].id, 'up');
          else if (e.deltaY < 0 && hasPrev) slideToClip(filteredClips[activeFeedIndex - 1].id, 'down');
        };
        return (
          <div
            onTouchStart={handlePlayerTouchStart}
            onTouchMove={handlePlayerTouchMove}
            onTouchEnd={handlePlayerTouchEnd}
            onWheel={handlePlayerWheel}
            className="fixed inset-x-0 top-0 z-[65] flex h-[100dvh] touch-none flex-col overflow-hidden bg-white text-[#0F172A]"
          >
            {/* 상단 컨트롤 바 */}
            <div className="mx-auto flex w-full max-w-md items-center justify-between gap-2 border-b border-slate-100 bg-white px-4 py-2.5">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 whitespace-nowrap text-[11px] font-bold text-emerald-700">
                  <span className="shrink-0">{formatCountryBadge(c)}</span>
                  <span className="shrink-0 text-slate-300">·</span>
                  <span className="min-w-0 truncate">@{c.username}</span>
                  <span className="shrink-0 text-slate-300">·</span>
                  <span className="shrink-0">{t.qualityScore} {c.aiQualityScore}{u.scoreUnit}</span>
                  <span className="shrink-0 text-slate-300">·</span>
                  <span className="shrink-0">👍 {c.passVotes}</span>
                </div>
                <h3 className="mt-0.5 truncate text-sm font-extrabold text-[#0F172A]">{displayTitle}</h3>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  disabled={!hasPrev}
                  onClick={goPrevClip}
                  aria-label="Previous"
                  className="rounded-none border border-slate-200 bg-slate-50 p-1.5 text-slate-700 hover:bg-slate-100 disabled:opacity-30"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={!hasNext}
                  onClick={goNextClip}
                  aria-label="Next"
                  className="rounded-none border border-slate-200 bg-slate-50 p-1.5 text-slate-700 hover:bg-slate-100 disabled:opacity-30"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveFeedClipId(null)}
                  aria-label="Close"
                  className="rounded-none border border-slate-200 bg-slate-50 p-1.5 text-slate-700 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* 중앙 풀스크린 비디오 영역 (첫 스포트라이트와 동일한 꽉 찬 object-cover + 쇼츠식 밀림 슬라이드) */}
            <div className="mx-auto flex min-h-0 w-full max-w-md flex-1 items-center justify-center overflow-hidden bg-white px-3 py-2">
              <div
                style={{
                  transform: `translateY(${playerDragY}px)`,
                  opacity: Math.max(0.35, 1 - Math.abs(playerDragY) / 420),
                }}
                className={`h-full w-full ${playerDragging ? '' : 'transition-[transform,opacity] duration-200 ease-out'}`}
              >
                {c.videoUrl ? (
                  <video
                    key={c.id}
                    autoPlay
                    controls
                    playsInline
                    poster={c.thumbnailUrl ?? undefined}
                    src={`${c.videoUrl}?token=${encodeURIComponent(getAuthToken() || '')}`}
                    onTimeUpdate={(e) => {
                      const sec = Math.floor(e.currentTarget.currentTime);
                      setWatchedSecondsByClip((prev) =>
                        sec > (prev[c.id] ?? 0) ? { ...prev, [c.id]: sec } : prev,
                      );
                    }}
                    onEnded={() => {
                      setWatchedSecondsByClip((prev) => ({
                        ...prev,
                        [c.id]: Math.max(prev[c.id] ?? 0, Math.ceil(c.durationSec || 6)),
                      }));
                    }}
                    className="h-full w-full rounded-2xl bg-slate-100 object-cover shadow-sm"
                  />
                ) : null}
              </div>
            </div>

            {/* 하단 원탭 검수 & 공유 패널 (Pi Browser 안드로이드 3버튼 내비게이션 바 회피 여백 확보) */}
            <div className="mx-auto w-full max-w-md space-y-2 border-t border-slate-200 bg-white px-4 pb-[calc(4.5rem+env(safe-area-inset-bottom,0px))] pt-3">
              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600">
                <p className="line-clamp-1 flex-1">
                  <strong className="text-emerald-700">{t.coachingTipTitle}:</strong> {displayTip}
                </p>
                <button
                  type="button"
                  onClick={() => handleTryThisClip(c, displayTitle)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-none border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-extrabold text-amber-800 hover:bg-amber-100"
                >
                  🎯 {locale === 'ko' ? '나도 도전' : 'Try This'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCommentInput('');
                    setCommentsClipId(c.id);
                  }}
                  className="inline-flex shrink-0 items-center gap-1 rounded-none border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100"
                >
                  <MessageCircle className="h-3 w-3" />
                  {(c.comments ?? []).length}
                </button>
                <button
                  type="button"
                  onClick={() => void handleShareLink('OneTake', buildChallengeShareText(c, displayTitle))}
                  className="inline-flex shrink-0 items-center gap-1 rounded-none border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                >
                  <Share2 className="h-3 w-3" />
                  {u.shareClipBtn}
                </button>
                {!isMine && (
                  <button
                    type="button"
                    onClick={() => void handleReportClip(c.id)}
                    className="shrink-0 rounded-none border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-bold text-rose-600"
                  >
                    {t.reportUnsafe}
                  </button>
                )}
              </div>

              {isMine ? (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700">
                  <span className="truncate">{t.myClipWaiting}</span>
                  {!c.rewardPaid && (
                    <button
                      type="button"
                      disabled={deletingClipId === c.id}
                      onClick={() => setConfirmDeleteClip(c)}
                      className="inline-flex items-center gap-1 rounded-none border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-600"
                    >
                      <Trash2 className="h-3 w-3" />
                      {locale === 'ko' ? '삭제' : 'Delete'}
                    </button>
                  )}
                </div>
              ) : alreadyVoted || c.status !== 'pending' ? (
                <div className="flex items-center gap-2">
                  <div className="flex-1 rounded-xl border border-emerald-200 bg-emerald-50 py-2 text-center text-xs font-bold text-emerald-700">
                    {t.alreadyVoted}
                  </div>
                  {hasNext && (
                    <button
                      type="button"
                      onClick={goNextClip}
                      className="rounded-none bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white"
                    >
                      {locale === 'ko' ? '다음 영상 →' : 'Next →'}
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="text-center text-[11px] font-medium text-slate-500">
                    {!canSubmitReview
                      ? u.watchHalfPrompt(watchedSec, requiredWatchSec)
                      : locale === 'ko'
                        ? '판정 시 다음 영상으로 자동 이동 · 합의 일치 시 +5 TK'
                        : 'Auto-advances to next clip after voting · +5 TK on consensus'}
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      disabled={!canSubmitReview}
                      onClick={() => void voteAndNext('pass')}
                      className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-none bg-emerald-600 btn-reflect-green py-2.5 text-[13px] font-extrabold text-white disabled:bg-slate-200 disabled:text-slate-400"
                    >
                      <ThumbsUp className="h-3.5 w-3.5 shrink-0" />
                      {t.votePass} (+5 TK)
                    </button>
                    <button
                      disabled={!canSubmitReview}
                      onClick={() => void voteAndNext('reject')}
                      className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-none border border-rose-200 bg-rose-50 py-2.5 text-[13px] font-bold text-rose-600 disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400"
                    >
                      <ThumbsDown className="h-3.5 w-3.5 shrink-0" />
                      {t.voteReject}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* 클린 댓글 & 원탭 글로벌 응원 바텀시트 */}
      {commentsClipId && (() => {
        const targetClip = clips.find((item) => item.id === commentsClipId);
        if (!targetClip) return null;
        const list = targetClip.comments ?? [];
        const cheerChips =
          locale === 'ko'
            ? ['👏 멋져요!', '🔥 대박!', '🎯 완벽 원테이크!', '🌍 응원해요!']
            : ['👏 Awesome!', '🔥 Fire!', '🎯 Clean OneTake!', '🌍 Go Pioneer!'];
        const uname = (user?.username || '').toLowerCase();
        const isClipOwner = Boolean(
          user &&
            (targetClip.uid === user.uid ||
              (Boolean(uname) && targetClip.username?.toLowerCase() === uname)),
        );
        return (
          <div className="fixed inset-0 z-[72] flex items-end justify-center bg-slate-900/45 backdrop-blur-[1px]">
            <div className="flex max-h-[76dvh] w-full max-w-md flex-col rounded-t-3xl border-t border-slate-200 bg-white pb-[calc(3.5rem+env(safe-area-inset-bottom,0px))] text-[#0F172A] shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                <div className="flex items-center gap-1.5">
                  <MessageCircle className="h-4 w-4 text-emerald-600" />
                  <h3 className="text-sm font-extrabold">
                    {locale === 'ko' ? `댓글 ${list.length}` : `Comments (${list.length})`}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setCommentsClipId(null)}
                  className="rounded-none border border-slate-200 bg-slate-50 p-1.5 text-slate-600"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* 원탭 글로벌 응원 칩 */}
              <div className="flex gap-1.5 overflow-x-auto border-b border-slate-100 px-4 py-2 no-scrollbar">
                {cheerChips.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    disabled={busyComment}
                    onClick={() => void handlePostComment(targetClip.id, chip)}
                    className="shrink-0 whitespace-nowrap rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                  >
                    {chip}
                  </button>
                ))}
              </div>

              {/* 댓글 목록 */}
              <div className="flex-1 space-y-2.5 overflow-y-auto px-4 py-3">
                {list.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-400">
                    {locale === 'ko'
                      ? '첫 응원 댓글을 남겨보세요! 위 버튼으로 1초 만에 응원할 수 있어요.'
                      : 'Be the first to cheer! Tap a quick reaction above or write a short note.'}
                  </p>
                ) : (
                  [...list].reverse().map((cm) => {
                    const canDelete = Boolean(
                      isClipOwner ||
                        (user &&
                          (cm.uid === user.uid ||
                            (Boolean(uname) && cm.username?.toLowerCase() === uname))),
                    );
                    const flag =
                      cm.countryCode && /^[A-Z]{2}$/.test(cm.countryCode)
                        ? cm.countryCode
                            .split('')
                            .map((ch) => String.fromCodePoint(127397 + ch.charCodeAt(0)))
                            .join('')
                        : '🌍';
                    return (
                      <div
                        key={cm.id}
                        className="flex items-start justify-between gap-2 rounded-2xl border border-slate-100 bg-slate-50/70 px-3 py-2"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1 text-[11px] font-bold text-slate-600">
                            <span>{flag}</span>
                            <span className="truncate text-emerald-700">@{cm.username}</span>
                            <span className="text-slate-300">·</span>
                            <span className="text-[10px] font-normal text-slate-400">
                              {new Date(cm.createdAt).toLocaleDateString()}
                            </span>
                          </div>
                          <p className="mt-0.5 break-words text-[13px] leading-snug text-[#0F172A]">
                            {cm.text}
                          </p>
                        </div>
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteComment(targetClip.id, cm.id)}
                            aria-label="Delete comment"
                            className="shrink-0 p-1 text-slate-400 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* 댓글 입력창 */}
              <div className="border-t border-slate-200 bg-white px-4 pt-2.5">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handlePostComment(targetClip.id, commentInput);
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    maxLength={120}
                    value={commentInput}
                    onChange={(e) => setCommentInput(e.target.value)}
                    placeholder={
                      locale === 'ko'
                        ? '따뜻한 한 줄 응원 (최대 120자 · 링크 금지)'
                        : 'Write a friendly comment (max 120 chars, no links)'
                    }
                    className="min-w-0 flex-1 rounded-none border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-[#0F172A] placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={busyComment || !commentInput.trim()}
                    className="inline-flex shrink-0 items-center gap-1 rounded-none bg-emerald-600 px-3.5 py-2 text-xs font-extrabold text-white disabled:bg-slate-200 disabled:text-slate-400"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {locale === 'ko' ? '등록' : 'Post'}
                  </button>
                </form>
              </div>
            </div>
          </div>
        );
      })()}

      {/* 내 원테이크 방 (My OneTake Room) 모달 */}
      {myRoomOpen && user && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-900/55 p-0 sm:items-center sm:p-4">
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-[#F5F7FA] p-5 pb-8 shadow-2xl sm:rounded-3xl">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-600">
                  {locale === 'ko' ? '내 원테이크 방' : 'My OneTake Room'}
                </span>
                <div className="mt-0.5 flex items-center gap-2">
                  <h2 className="truncate text-lg font-extrabold text-[#0F172A]">@{user.username}</h2>
                  {isPro && (
                    <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-extrabold text-amber-800">
                      PLUS +20%
                    </span>
                  )}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleShareMyRoom()}
                  className="inline-flex items-center gap-1 rounded-none border border-emerald-200 bg-white px-2.5 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-50"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  {locale === 'ko' ? '공유' : 'Share'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMyRoomOpen(false);
                    handleSignOut();
                  }}
                  title={t.signOut}
                  className="inline-flex items-center gap-1 rounded-none border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setMyRoomOpen(false)}
                  aria-label="Close"
                  className="rounded-none border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* 내 활동 요약 4칸 */}
            <div className="mt-4 grid grid-cols-4 gap-2">
              <div className="rounded-2xl border border-slate-200 bg-white p-2.5 text-center">
                <div className="text-[11px] font-semibold text-slate-500">{locale === 'ko' ? '내 영상' : 'Clips'}</div>
                <div className="mt-0.5 text-base font-extrabold text-[#0F172A]">
                  {clips.filter((c) => isOwnClip(c) && Boolean(c.videoUrl)).length}
                </div>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-2.5 text-center">
                <div className="text-[11px] font-semibold text-slate-500">{locale === 'ko' ? '합의' : 'Verified'}</div>
                <div className="mt-0.5 text-base font-extrabold text-emerald-600">
                  {clips.filter((c) => isOwnClip(c) && c.status === 'verified').length}
                </div>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-2.5 text-center">
                <div className="text-[11px] font-semibold text-slate-500">{locale === 'ko' ? '받은 👍' : 'Votes'}</div>
                <div className="mt-0.5 text-base font-extrabold text-amber-600">{myTotalVotes}</div>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-2.5 text-center">
                <div className="text-[11px] font-semibold text-slate-500">{locale === 'ko' ? '내 TK' : 'My TK'}</div>
                <div className="mt-0.5 text-base font-extrabold text-sky-600">{user.apPoints}</div>
              </div>
            </div>

            {/* 내 영상 상태 탭 */}
            <div className="mt-4 grid grid-cols-4 gap-1.5">
              {(
                [
                  ['all', locale === 'ko' ? '전체' : 'All'],
                  ['verified', locale === 'ko' ? '합의 완료' : 'Verified'],
                  ['pending', locale === 'ko' ? '검사 대기' : 'Pending'],
                  ['rejected', locale === 'ko' ? '반려' : 'Rejected'],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setMyRoomFilter(k)}
                  className={`rounded-none py-1.5 text-xs font-bold transition ${
                    myRoomFilter === k
                      ? 'bg-emerald-600 text-white'
                      : 'border border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* 내가 올린 원테이크 목록 */}
            <div className="mt-4 space-y-3">
              {myClips.length === 0 ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
                  {locale === 'ko'
                    ? '아직 이 분류에 올린 원테이크 영상이 없어요. 첫 시그니처 액션을 촬영해 보세요!'
                    : 'No clips in this filter yet. Shoot your first signature OneTake!'}
                </div>
              ) : (
                myClips.map((c) => {
                  const isPinned = pinnedClipId === c.id;
                  const cleanTitle =
                    (c.missionTitle || '').replace(/^[\p{Extended_Pictographic}\uFE0F\u200D\s]+/u, '').trim() ||
                    c.missionTitle;
                  return (
                    <div
                      key={c.id}
                      className={`rounded-2xl border bg-white p-3.5 shadow-sm ${
                        isPinned ? 'border-emerald-400 ring-1 ring-emerald-200' : 'border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          {isPinned && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-extrabold text-emerald-700">
                              <Pin className="h-3 w-3" />
                              {locale === 'ko' ? '대표 시그니처' : 'Pinned'}
                            </span>
                          )}
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-extrabold text-emerald-700">
                            👍 {c.passVotes}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                              c.status === 'verified'
                                ? 'bg-emerald-50 text-emerald-700'
                                : c.status === 'rejected'
                                  ? 'bg-rose-50 text-rose-700'
                                  : 'bg-amber-50 text-amber-700'
                            }`}
                          >
                            {c.status === 'verified'
                              ? t.statusVerified
                              : c.status === 'rejected'
                                ? t.statusRejected
                                : t.statusPending}
                          </span>
                        </div>
                        <span className="text-[11px] font-bold text-slate-500">
                          {t.qualityScore} {c.aiQualityScore}
                        </span>
                      </div>

                      <h4 className="mt-1.5 text-sm font-extrabold text-[#0F172A]">{cleanTitle}</h4>

                      {c.videoUrl && (
                        <video
                          controls
                          playsInline
                          preload="none"
                          poster={c.thumbnailUrl ?? undefined}
                          src={`${c.videoUrl}?token=${encodeURIComponent(getAuthToken() || '')}`}
                          className="mt-2.5 max-h-[260px] w-full rounded-xl bg-black object-contain"
                        />
                      )}

                      <div className="mt-2.5 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => togglePinClip(c.id)}
                          className={`inline-flex items-center gap-1 rounded-none border px-2.5 py-1 text-xs font-bold ${
                            isPinned
                              ? 'border-emerald-600 bg-emerald-600 text-white'
                              : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          <Pin className="h-3 w-3" />
                          {isPinned
                            ? locale === 'ko'
                              ? '고정 해제'
                              : 'Unpin'
                            : locale === 'ko'
                              ? '대표 고정'
                              : 'Pin Top'}
                        </button>
                        <div className="flex items-center gap-1.5">
                          {c.videoUrl && (
                            <button
                              type="button"
                              disabled={savingClipId === c.id}
                              onClick={() => void handleSaveOwnClip(c, cleanTitle)}
                              className="inline-flex items-center gap-1 rounded-none border border-sky-200 bg-white px-2.5 py-1 text-xs font-bold text-sky-700 hover:bg-sky-50 disabled:opacity-50"
                            >
                              <Download className="h-3 w-3" />
                              {savingClipId === c.id
                                ? locale === 'ko'
                                  ? '저장 중'
                                  : 'Saving'
                                : locale === 'ko'
                                  ? '저장'
                                  : 'Save'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleShareLink('OneTake', buildChallengeShareText(c, cleanTitle))}
                            className="inline-flex items-center gap-1 rounded-none border border-emerald-200 bg-white px-2.5 py-1 text-xs font-bold text-emerald-700 hover:bg-emerald-50"
                          >
                            <Share2 className="h-3 w-3" />
                            {u.shareClipBtn}
                          </button>
                          {!c.rewardPaid && (
                            <button
                              type="button"
                              disabled={deletingClipId === c.id}
                              onClick={() => setConfirmDeleteClip(c)}
                              className="inline-flex items-center gap-1 rounded-none border border-rose-200 bg-white px-2.5 py-1 text-xs font-bold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                            >
                              <Trash2 className="h-3 w-3" />
                              {locale === 'ko' ? '삭제' : 'Delete'}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* 삭제 확인 모달 (Pi Browser 안전 인앱 확인창) */}
      {confirmDeleteClip && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-xs rounded-3xl bg-white p-5 text-center shadow-2xl">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
              <Trash2 className="h-6 w-6" />
            </div>
            <h3 className="mt-3 text-base font-extrabold text-[#0F172A]">
              {locale === 'ko' ? '정말 삭제하시겠습니까?' : 'Delete this clip?'}
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
              {locale === 'ko'
                ? '삭제한 원테이크 영상은 복구할 수 없습니다.'
                : 'Once deleted, this OneTake clip cannot be recovered.'}
            </p>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busyDelete}
                onClick={() => setConfirmDeleteClip(null)}
                className="rounded-none border border-slate-200 bg-slate-50 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
              >
                {locale === 'ko' ? '취소' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={busyDelete}
                onClick={async () => {
                  const target = confirmDeleteClip;
                  setBusyDelete(true);
                  await handleDeleteClip(target.id);
                  if (activeFeedClipId === target.id) setActiveFeedClipId(null);
                  setBusyDelete(false);
                  setConfirmDeleteClip(null);
                }}
                className="rounded-none bg-rose-600 py-2.5 text-xs font-extrabold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {busyDelete
                  ? locale === 'ko'
                    ? '삭제 중...'
                    : 'Deleting...'
                  : locale === 'ko'
                    ? '삭제하기'
                    : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {infoModalEl}
    </div>
  );
}
