'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  Award,
  CheckCircle2,
  ClipboardCopy,
  Cpu,
  Download,
  Film,
  Flame,
  Globe,
  Play,
  PlusCircle,
  ShieldCheck,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Upload,
  Video,
  X,
} from 'lucide-react';
import { api, getAuthToken, setAuthToken } from '@/lib/apiClient';
import { DATASET_PACK, DEMO_MODE_ALLOWED, MISSION_BOUNTY, PASS, type DatasetCategory } from '@/lib/constants';
import {
  DEFAULT_LOCALE,
  SUPPORTED_LOCALES,
  formatKind,
  formatViewpoint,
  getDict,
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

type NavTab = 'missions' | 'feed' | 'solohost' | 'pass';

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
  sampleLimit: number;
  records: Array<Record<string, unknown>>;
}

export default function OneTakeApp() {
  const [locale, setLocale] = useState<Locale>(DEFAULT_LOCALE);
  const t = useMemo(() => getDict(locale), [locale]);

  const [tab, setTab] = useState<NavTab>('feed');
  const [missionFilter, setMissionFilter] = useState<'all' | MissionKind>('all');
  const [feedFilter, setFeedFilter] = useState<'all' | 'pending' | 'verified'>('all');
  const [feedSort, setFeedSort] = useState<'popular' | 'latest'>('popular');
  const [datasetCategory, setDatasetCategory] = useState<DatasetCategory>('all');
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
  const [viewpoint, setViewpoint] = useState<ViewpointMode>('egocentric_hand');
  const [durationSec, setDurationSec] = useState<number>(8.5);
  const [thumbUrl, setThumbUrl] = useState<string | null>(null);
  const [frameSamples, setFrameSamples] = useState<string[]>([]);
  const [videoMetrics, setVideoMetrics] = useState<VideoQualityMetrics | null>(null);
  const [videoSelectedName, setVideoSelectedName] = useState<string | null>(null);
  const [selectedVideoFile, setSelectedVideoFile] = useState<File | null>(null);
  const [consentChecked, setConsentChecked] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [latestClip, setLatestClip] = useState<ActionClip | null>(null);
  const [camOpen, setCamOpen] = useState(false);
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [recording, setRecording] = useState(false);
  const [recSec, setRecSec] = useState(0);
  const [countdownSec, setCountdownSec] = useState<number | null>(null);
  const liveVideoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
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

  const loadAll = useCallback(async () => {
    try {
      const meRes = await api<MePayload>('/api/me');
      if (!meRes.user) {
        setUser(null);
        setIsPro(meRes.isPro);
        setDailyFreeLeft(meRes.dailyFreeLeft);
        setPaymentsMode(meRes.paymentsMode);
        setLedger(meRes.ledger);
        return;
      }

      const [mRes, cRes, shRes] = await Promise.all([
        api<{ missions: OneTakeMission[] }>('/api/missions'),
        api<{ clips: ActionClip[] }>('/api/clips'),
        api<SoloHostPayload>(`/api/solohost/export?category=${datasetCategory}`),
      ]);
      // 모든 초기 데이터가 준비된 뒤 한 번에 상태를 반영해 2번 화면 전환(깜빡임) 방지
      setMissions(mRes.missions);
      setClips(cRes.clips);
      setSoloHostData(shRes);
      setUser(meRes.user);
      setIsPro(meRes.isPro);
      setDailyFreeLeft(meRes.dailyFreeLeft);
      setPaymentsMode(meRes.paymentsMode);
      setLedger(meRes.ledger);
    } catch {
      /* best-effort */
    } finally {
      setBooting(false);
    }
  }, [datasetCategory]);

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
  };

  const startInAppCamera = async (targetFacing: 'environment' | 'user' = facing) => {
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
          audio: true,
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: targetFacing }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
      }
      streamRef.current = stream;
      setFacing(targetFacing);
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
    const mr = mime ? new MediaRecorder(streamRef.current, { mimeType: mime }) : new MediaRecorder(streamRef.current);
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
      // 핸즈프리 10초 자동 정지
      if (elapsed >= 10 && mr.state === 'recording') {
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
    let left = 3;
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
    setViewpoint(mission.viewpoint);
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
    if (!consentChecked) {
      showToast(t.errConsent);
      return;
    }
    setAnalyzing(true);
    try {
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

      const res = await api<{ clip: ActionClip; user: OneTakeUser; passedGate: boolean; pendingRewardAp: number }>(
        '/api/clips',
        {
          method: 'POST',
          body: JSON.stringify({
            missionId: activeMission.id,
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
      showToast((err as Error).message);
    } finally {
      setAnalyzing(false);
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

  const handleDownloadJsonl = async (category: DatasetCategory = datasetCategory) => {
    try {
      const token = getAuthToken();
      const res = await fetch(`/api/solohost/export?format=jsonl&category=${category}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = soloHostData?.unlocked ? `onetake-${category}-om1.jsonl` : 'onetake-sample-om1.jsonl';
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

  const filteredClips = useMemo(() => {
    const base = feedFilter === 'all' ? clips : clips.filter((c) => c.status === feedFilter);
    if (feedSort === 'popular') {
      return [...base].sort(
        (a, b) =>
          Number(Boolean(b.videoUrl)) - Number(Boolean(a.videoUrl)) ||
          b.passVotes - a.passVotes ||
          b.aiQualityScore - a.aiQualityScore,
      );
    }
    const uid = user?.uid ?? '';
    const canVote = (c: ActionClip) => c.status === 'pending' && Boolean(uid) && c.uid !== uid && !c.votedBy[uid];
    return [...base].sort((a, b) => Number(canVote(b)) - Number(canVote(a)));
  }, [clips, feedFilter, feedSort, user?.uid]);

  const soloHostApiUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/api/solohost/export?format=jsonl` : '/api/solohost/export?format=jsonl';

  /* ---------- 초기 로딩 스플래시: 로그인/빈 화면 깜빡임 없이 단번에 전환 ---------- */
  if (booting && !user) {
    return (
      <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center bg-[#F5F7FA] px-6 text-center text-[#0F172A]">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-md shadow-emerald-600/20">
          <Video className="h-8 w-8" />
        </div>
        <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-[#0F172A]">OneTake</h1>
        <p className="mt-2 text-xs font-medium text-slate-500">불러오는 중...</p>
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

        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-md shadow-emerald-600/20">
          <Video className="h-8 w-8" />
        </div>
        <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-[#0F172A]">OneTake</h1>
        <p className="mt-2 text-sm font-medium text-slate-600">{t.loginGateTitle}</p>

        <div className="mt-5 flex flex-wrap justify-center gap-2 text-xs font-semibold text-slate-600">
          <span className="rounded-full border border-slate-200 bg-white px-3 py-1">무편집 챌린지</span>
          <span className="rounded-full border border-slate-200 bg-white px-3 py-1">5~15초 숏폼</span>
          <span className="rounded-full border border-slate-200 bg-white px-3 py-1">Pi 보상</span>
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
            className="mt-5 w-full rounded-2xl bg-emerald-600 py-4 text-base font-extrabold text-white shadow-sm transition hover:bg-emerald-700 active:scale-[0.99] disabled:opacity-50"
          >
            {t.signInPi}
          </button>

          {DEMO_MODE_ALLOWED && (
            <button
              onClick={() => void handleSignIn(true)}
              disabled={busyAuth}
              className="mt-2.5 w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 text-xs font-semibold text-slate-600"
            >
              {t.signInDemo} (dev only)
            </button>
          )}
        </div>

        {toast && <p className="mt-4 text-sm font-semibold text-rose-600">{toast}</p>}

        <div className="mt-6 flex justify-center gap-5 text-xs font-medium text-slate-500">
          <Link href="/privacy" className="hover:text-[#0F172A]">
            {t.privacyLink}
          </Link>
          <Link href="/terms" className="hover:text-[#0F172A]">
            {t.termsLink}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col bg-[#F5F7FA] pb-14 text-[#0F172A]">
      {/* Top Header + Sticky 4-Tab Navigation */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="flex items-center justify-between gap-2 px-4 py-2.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
              <Video className="h-4.5 w-4.5" />
            </div>
            <div>
              <span className="text-base font-extrabold tracking-tight text-[#0F172A]">OneTake</span>
              <p className="text-[11px] font-medium text-slate-500 line-clamp-1">{t.brandTagline}</p>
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
              onClick={handleSignOut}
              className="rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-700"
            >
              @{user.username}
            </button>
          </div>
        </div>

        {/* 고정 4대 핵심 메뉴 (상단 배치) */}
        <nav className="grid grid-cols-4 gap-1 border-t border-slate-100 px-3 py-1.5">
          {(
            [
              ['feed', t.navFeed, CheckCircle2],
              ['missions', t.navMissions, Video],
              ['solohost', t.navSoloHost, Cpu],
              ['pass', t.navPass, Award],
            ] as const
          ).map(([id, label, Icon]) => {
            const active = tab === id;
            return (
              <button
                key={id}
                onClick={() => setTab(id)}
                className={`flex items-center justify-center gap-1 rounded-xl py-2 text-xs font-extrabold transition ${
                  active ? 'bg-emerald-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </nav>
      </header>

      {/* Toast */}
      {toast && (
        <div className="fixed left-1/2 top-28 z-50 -translate-x-1/2 rounded-full border border-emerald-200 bg-[#0F172A] px-4 py-2 text-xs font-bold text-white shadow-lg">
          {toast}
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 space-y-4 px-4 pt-3.5">

        {/* TAB 1: MISSIONS & CAPTURE */}
        {tab === 'missions' && (
          <div className="animate-rise space-y-5">
            {(() => {
              const pendingCount = clips.filter((c) => c.status === 'pending').length;
              const featured = missions[0];
              const freeMission = missions.find((m) => m.id === 'm-desk-reset') ?? missions[1] ?? featured;
              return (
                <div className="rounded-3xl border border-emerald-200 bg-white p-5 shadow-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex shrink-0 items-center rounded-full bg-amber-50 px-3 py-1 text-xs font-extrabold text-amber-700">
                      오늘의 챌린지 · +{((featured?.rewardAp ?? 100) / 100).toFixed(1)} Pi
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setFeedFilter(pendingCount > 0 ? 'pending' : 'all');
                        setTab('feed');
                      }}
                      className="shrink-0 rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-xs font-bold text-sky-700"
                    >
                      영상 검사 {pendingCount}건 →
                    </button>
                  </div>

                  <h1 className="mt-3 whitespace-pre-line text-[21px] font-extrabold leading-snug tracking-tight text-[#0F172A]">
                    {featured ? pickLocalized(featured.title, locale) : t.heroTitle}
                  </h1>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                    {featured ? pickLocalized(featured.instruction, locale) : t.heroSub}
                  </p>

                  {featured && (
                    <div className="mt-4 space-y-2">
                      <button
                        type="button"
                        onClick={() => openMissionCapture(featured)}
                        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 py-4 text-[15px] font-extrabold text-white shadow-sm transition hover:bg-emerald-700 active:scale-[0.99]"
                      >
                        <Play className="h-4 w-4 fill-current" />
                        {t.recordOneTake} →
                      </button>
                      {freeMission && (
                        <button
                          type="button"
                          onClick={() => openMissionCapture(freeMission)}
                          className="flex w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 py-3 text-xs font-extrabold text-[#0F172A] transition hover:bg-slate-100"
                        >
                          ✨ 자유 주제 원샷 원테이크 올리기
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Category Filter */}
            <div className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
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
                  className={`shrink-0 rounded-full px-4 py-2 text-xs font-bold transition ${
                    missionFilter === key
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'border border-slate-200 bg-white text-slate-600 hover:border-emerald-300'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Mission Cards — 크고 시원한 폰트 & 전폭 촬영 버튼 */}
            <div className="space-y-4">
              {filteredMissions.map((m) => (
                <div
                  key={m.id}
                  className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-emerald-300"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-bold ${
                        m.kind === 'daily_habit'
                          ? 'bg-emerald-50 text-emerald-700'
                          : m.kind === 'robot_edge'
                            ? 'bg-sky-50 text-sky-700'
                            : 'bg-amber-50 text-amber-700'
                      }`}
                    >
                      {formatKind(m.kind, t)}
                    </span>
                    <div className="flex items-center gap-1.5 text-xs font-extrabold">
                      <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-700">
                        +{(m.rewardAp / 100 || 1).toFixed(1)} Pi 적립
                      </span>
                      {m.bountyPi > 0 && (
                        <span className="rounded-full bg-amber-50 px-2.5 py-1 text-amber-700">
                          의뢰 {m.bountyPi} π
                        </span>
                      )}
                    </div>
                  </div>

                  <h3 className="mt-3 text-[17px] font-extrabold leading-snug text-[#0F172A]">
                    {pickLocalized(m.title, locale)}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                    {pickLocalized(m.instruction, locale)}
                  </p>

                  <div className="mt-3 flex items-center justify-between text-xs font-medium text-slate-500">
                    <span>{formatViewpoint(m.viewpoint, t)}</span>
                    <span>
                      {m.completedCount} / {m.targetCount} · {t.rewardOnVerify}
                    </span>
                  </div>

                  <button
                    onClick={() => openMissionCapture(m)}
                    className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 py-3.5 text-sm font-extrabold text-emerald-700 transition hover:bg-emerald-600 hover:text-white active:scale-[0.99]"
                  >
                    <Video className="h-4 w-4" />
                    {t.recordOneTake}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 2: PLAYGROUND FEED — 입장 즉시 Top 영상이 바로 노출됨 */}
        {tab === 'feed' && (
          <div className="animate-rise space-y-3.5">
            <div className="space-y-2">
              <h2 className="text-lg font-extrabold tracking-tight text-[#0F172A]">{t.feedTitle}</h2>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setFeedFilter('all');
                    setFeedSort('popular');
                  }}
                  className={`shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                    feedFilter === 'all' && feedSort === 'popular'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'border border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  🔥 Top 인기
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFeedFilter('pending');
                    setFeedSort('latest');
                  }}
                  className={`shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                    feedFilter === 'pending'
                      ? 'bg-sky-600 text-white shadow-sm'
                      : 'border border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  검수 대기
                </button>
                <button
                  type="button"
                  onClick={() => setFeedFilter('verified')}
                  className={`shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                    feedFilter === 'verified'
                      ? 'bg-amber-500 text-white shadow-sm'
                      : 'border border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  합의 완료
                </button>
              </div>
            </div>

            {filteredClips.length === 0 ? (
              <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 shadow-sm">
                {t.emptyClips}
              </div>
            ) : (
              <div className="space-y-4">
                {filteredClips.map((c) => {
                  const alreadyVoted = Boolean(user && c.votedBy[user.uid]);
                  const isMine = Boolean(user && c.uid === user.uid);
                  const watchedSec = watchedSecondsByClip[c.id] ?? 0;
                  const requiredWatchSec = Math.max(3, Math.ceil((c.durationSec || 6) / 2));
                  const canSubmitReview = !c.videoUrl || watchedSec >= requiredWatchSec;
                  return (
                    <div key={c.id} className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-xs font-semibold text-slate-500">@{c.username}</span>
                          <h3 className="mt-0.5 text-base font-extrabold text-[#0F172A]">{c.missionTitle}</h3>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ${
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

                      {c.videoUrl ? (
                        <video
                          controls
                          playsInline
                          preload="metadata"
                          poster={c.thumbnailUrl ?? undefined}
                          src={`${c.videoUrl}?token=${encodeURIComponent(getAuthToken() || '')}`}
                          onTimeUpdate={(e) => {
                            const sec = Math.floor(e.currentTarget.currentTime);
                            if (sec > (watchedSecondsByClip[c.id] ?? 0)) {
                              setWatchedSecondsByClip((prev) => ({ ...prev, [c.id]: sec }));
                            }
                          }}
                          className="mx-auto mt-3 block h-auto max-h-[440px] w-auto max-w-full rounded-2xl border border-slate-200 bg-slate-100"
                        />
                      ) : (
                        c.thumbnailUrl && (
                          <img
                            src={c.thumbnailUrl}
                            alt={c.missionTitle}
                            className="mx-auto mt-3 block h-auto max-h-[360px] w-auto max-w-full rounded-2xl border border-slate-200 bg-slate-100"
                          />
                        )
                      )}

                      <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] font-bold">
                        <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-700">
                          {t.qualityScore} {c.aiQualityScore}점
                        </span>
                        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700">
                          {c.durationSec}s · {formatViewpoint(c.viewpoint, t)}
                        </span>
                        <span className="rounded-full bg-sky-50 px-2.5 py-1 text-sky-700">
                          안전 확인
                        </span>
                      </div>

                      <p className="mt-3 rounded-2xl bg-slate-50 px-3.5 py-2.5 text-xs leading-relaxed text-slate-700">
                        <strong className="text-emerald-700">{t.coachingTipTitle}:</strong> {c.coachingTip}
                      </p>

                      <div className="mt-3.5 border-t border-slate-100 pt-3.5">
                        <div className="mb-2.5 flex items-center justify-between text-xs text-slate-500">
                          <span>
                            {t.consensusStatus}: {c.passVotes} 👍 / {c.rejectVotes} 👎
                          </span>
                          {!isMine && (
                            <button
                              type="button"
                              onClick={() => void handleReportClip(c.id)}
                              className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-600 hover:bg-rose-100"
                            >
                              {t.reportUnsafe}
                            </button>
                          )}
                        </div>

                        {isMine ? (
                          <div className="rounded-xl bg-slate-50 py-2.5 text-center text-xs font-semibold text-slate-500">
                            {t.myClipWaiting}
                          </div>
                        ) : alreadyVoted || c.status !== 'pending' ? (
                          <div className="rounded-xl bg-emerald-50 py-2.5 text-center text-xs font-bold text-emerald-700">
                            {t.alreadyVoted}
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            <div className="grid grid-cols-2 gap-2">
                              <button
                                disabled={!canSubmitReview}
                                onClick={() => void handleVote(c.id, 'pass')}
                                className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-emerald-600 py-3 text-xs font-extrabold text-white shadow-sm transition hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-500"
                              >
                                <ThumbsUp className="h-3.5 w-3.5" />
                                {t.votePass} (+0.05 Pi)
                              </button>
                              <button
                                disabled={!canSubmitReview}
                                onClick={() => void handleVote(c.id, 'reject')}
                                className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-rose-200 bg-rose-50 py-3 text-xs font-bold text-rose-700 transition hover:bg-rose-100 disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400"
                              >
                                <ThumbsDown className="h-3.5 w-3.5" />
                                {t.voteReject}
                              </button>
                            </div>
                            <p className="text-center text-[11px] text-slate-500">
                              {!canSubmitReview
                                ? `영상을 절반 이상(${requiredWatchSec}초) 재생하면 버튼이 열립니다 (${watchedSec}/${requiredWatchSec}초)`
                                : '다수 합의와 일치하면 보상이 적립돼요'}
                            </p>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: SOLOHOST DATA MARKET */}
        {tab === 'solohost' && (
          <div className="animate-rise space-y-4">
            <div>
              <h2 className="text-xl font-extrabold tracking-tight text-[#0F172A]">{t.solohostTitle}</h2>
              <p className="mt-1 text-sm leading-relaxed text-slate-600">{t.solohostSub}</p>
            </div>

            {/* Category Selector Pills */}
            <div className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
              {(
                [
                  ['all', '전체'],
                  ['kitchen_pour', '주방·따르기'],
                  ['grasp_move', '집기·옮기기'],
                  ['zipper_pack', '포장·지퍼'],
                ] as const
              ).map(([cat, label]) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setDatasetCategory(cat)}
                  className={`shrink-0 rounded-full px-4 py-2 text-xs font-bold transition ${
                    datasetCategory === cat
                      ? 'bg-sky-600 text-white shadow-sm'
                      : 'border border-slate-200 bg-white text-slate-600 hover:border-sky-300'
                  }`}
                >
                  {label} ({soloHostData?.categoryCounts?.[cat] ?? 0})
                </button>
              ))}
            </div>

            {/* Envato-style Contributor Pool Banner */}
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs font-semibold text-emerald-800">
              데이터 팩 매출의 50%는 해당 영상 촬영·검수 기여자 보상 풀로 적립됩니다.
            </div>

            {/* Category Packs Overview when 'all' is selected */}
            {datasetCategory === 'all' && (
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    ['kitchen_pour', '주방·따르기'],
                    ['grasp_move', '집기·옮기기'],
                    ['zipper_pack', '포장·지퍼'],
                  ] as const
                ).map(([cat, label]) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setDatasetCategory(cat)}
                    className="rounded-2xl border border-sky-200 bg-white p-2.5 text-left shadow-sm transition hover:border-sky-400"
                  >
                    <div className="text-[11px] font-bold text-slate-600">{label}</div>
                    <div className="mt-1 text-xs font-extrabold text-sky-700">
                      {DATASET_PACK.CATEGORY_PRICE_PI} Pi 팩 →
                    </div>
                  </button>
                ))}
              </div>
            )}

            {/* Selected Category Pack Card (1 Pi) */}
            {datasetCategory !== 'all' && (
              <div className="rounded-3xl border border-sky-200 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="rounded-full bg-sky-50 px-3 py-1 text-xs font-bold text-sky-700">
                    개별 카테고리 팩 · {soloHostData?.verifiedCount ?? 0}개 영상
                  </span>
                  <span className="text-sm font-extrabold text-[#0F172A]">{DATASET_PACK.CATEGORY_PRICE_PI} Pi</span>
                </div>
                <h3 className="mt-3 text-lg font-extrabold text-[#0F172A]">
                  {datasetCategory === 'kitchen_pour'
                    ? '주방·따르기 동작 팩 (MP4 + JSONL)'
                    : datasetCategory === 'grasp_move'
                      ? '집기·옮기기 동작 팩 (MP4 + JSONL)'
                      : '포장·지퍼 동작 팩 (MP4 + JSONL)'}
                </h3>
                <p className="mt-1 text-xs text-slate-500">OpenMind OM1 · SoloHost 즉시 투입 규격</p>

                {soloHostData?.unlocked ? (
                  <button
                    type="button"
                    onClick={() => void handleDownloadJsonl(datasetCategory)}
                    className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-sky-600 py-3.5 text-sm font-extrabold text-white shadow-sm hover:bg-sky-700"
                  >
                    <Download className="h-4 w-4" />
                    이 카테고리 팩 JSONL 받기
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busyPay}
                    onClick={() => void handleBuyDatasetPack(datasetCategory, DATASET_PACK.CATEGORY_PRICE_PI)}
                    className="mt-4 w-full rounded-2xl bg-sky-600 py-3.5 text-sm font-extrabold text-white shadow-sm hover:bg-sky-700 disabled:opacity-50"
                  >
                    {DATASET_PACK.CATEGORY_PRICE_PI} Pi로 이 팩 받기
                  </button>
                )}
              </div>
            )}

            {/* All-in-One Full Pack Card (5 Pi) */}
            <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-700">
                  전체 올인원 팩 · {soloHostData?.categoryCounts?.all ?? soloHostData?.verifiedCount ?? 0}개
                </span>
                <span className="text-sm font-extrabold text-[#0F172A]">{DATASET_PACK.PRICE_PI} Pi</span>
              </div>
              <h3 className="mt-3 text-lg font-extrabold text-[#0F172A]">가정용 로봇 파지 올인원 세트</h3>
              <p className="mt-1 text-xs text-slate-500">검수 합의가 끝난 전체 10초 영상 + Action Trace JSONL 일괄 다운로드</p>

              <div className="mt-4 flex gap-2">
                <button
                  onClick={() => {
                    void navigator.clipboard?.writeText(soloHostApiUrl);
                    setCopiedApi(true);
                    setTimeout(() => setCopiedApi(false), 1800);
                  }}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-slate-50 py-3 text-xs font-bold text-[#0F172A]"
                >
                  <ClipboardCopy className="h-3.5 w-3.5 text-sky-600" />
                  {copiedApi ? t.solohostCopied : t.solohostCopyApi}
                </button>
                <button
                  type="button"
                  onClick={() => void handleDownloadJsonl(datasetCategory)}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-2xl border border-emerald-200 bg-emerald-50 py-3 text-xs font-bold text-emerald-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  {soloHostData?.unlocked ? '전체 JSONL 받기' : '샘플 2건 미리받기'}
                </button>
              </div>

              {soloHostData?.unlocked ? (
                <div className="mt-3 flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-700">
                  <ShieldCheck className="h-4 w-4 shrink-0" />
                  <span>{t.datasetUnlocked}</span>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleBuyDatasetPack('om1_verified_all', DATASET_PACK.PRICE_PI)}
                  disabled={busyPay}
                  className="mt-3 w-full rounded-2xl bg-emerald-600 py-3.5 text-sm font-extrabold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
                >
                  {t.buyDatasetPack}
                </button>
              )}

              <button
                type="button"
                onClick={() => setTab('pass')}
                className="mt-2.5 w-full rounded-2xl border border-slate-200 bg-slate-50 py-2.5 text-xs font-bold text-sky-700 hover:bg-sky-50"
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

        {/* TAB 4: PRO PASS, MY STATS & CUSTOM MISSION BOUNTY */}
        {tab === 'pass' && (
          <div className="animate-rise space-y-4">
            {/* 내 적립 · 참여 현황 (첫 화면에서 숨겨 깔끔하게 이곳에 배치) */}
            {(() => {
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
                        {((user?.apPoints ?? 0) / 100).toFixed(2)} Pi ({t.rewardOnVerify})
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
                </div>
              );
            })()}

            {/* 30-Day Plus Pass Card */}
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
                className="mt-5 w-full rounded-2xl bg-[#0F172A] py-4 text-sm font-extrabold text-white shadow-sm transition hover:bg-slate-800 active:scale-[0.99] disabled:opacity-50"
              >
                {isPro ? t.proExtend : t.buyProPass}
              </button>
            </div>

            {/* Commission Custom Mission */}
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
                    className={`flex-1 rounded-2xl py-2.5 text-xs font-bold transition ${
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
                  {([1, 2, 5, 10] as const).map((pi) => (
                    <button
                      type="button"
                      key={pi}
                      onClick={() => setBountyPi(pi)}
                      className={`rounded-2xl py-2.5 text-xs font-extrabold transition ${
                        bountyPi === pi
                          ? 'border border-amber-400 bg-amber-50 text-amber-800'
                          : 'border border-slate-200 bg-slate-50 text-slate-600'
                      }`}
                    >
                      {pi} π
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                disabled={busyPay}
                className="w-full rounded-2xl bg-emerald-600 py-3.5 text-sm font-extrabold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
              >
                {t.bountySubmitWithPi(bountyPi)}
              </button>
            </form>

            {/* Recent Ledger */}
            {ledger.length > 0 && (
              <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                <h3 className="mb-2.5 text-xs font-bold text-slate-600">{t.ledgerTitle}</h3>
                <div className="space-y-2">
                  {ledger.slice(0, 6).map((row) => (
                    <div key={row.id} className="flex items-center justify-between text-xs">
                      <span className="truncate text-slate-600">{row.memo}</span>
                      <span className="shrink-0 font-bold text-emerald-700">
                        {row.amountPi !== 0 ? `${row.amountPi} π` : `+${(row.amountAp / 100).toFixed(2)} Pi`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-center gap-5 pt-2 text-xs font-medium text-slate-500">
              <Link href="/privacy" className="hover:text-[#0F172A]">
                {t.privacyLink}
              </Link>
              <Link href="/terms" className="hover:text-[#0F172A]">
                {t.termsLink}
              </Link>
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
                <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-slate-100 p-1.5 text-center text-[11px] font-bold">
                  <div className="rounded-xl bg-emerald-600 py-1.5 text-white">1. 카메라 ✓</div>
                  <div
                    className={`rounded-xl py-1.5 ${
                      videoSelectedName ? 'bg-emerald-600 text-white' : 'bg-white text-sky-700 shadow-sm'
                    }`}
                  >
                    2. 10초 촬영 {videoSelectedName ? '✓' : ''}
                  </div>
                  <div
                    className={`rounded-xl py-1.5 ${
                      videoSelectedName && consentChecked ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-400'
                    }`}
                  >
                    3. 제출
                  </div>
                </div>

                {camOpen ? (
                  <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-900">
                    필수: 편집·상업음원 금지 · 본인 단독 · 5~15초 원테이크 (비의료 참고용)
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
                      ※ 웰니스·동작 챌린지는 의료적 진단·치료를 대체하지 않는 참고용 기록입니다.
                    </p>
                  </div>
                )}

                <div className="flex gap-2">
                  {(['egocentric_hand', 'static_third_person'] as const).map((vp) => (
                    <button
                      type="button"
                      key={vp}
                      onClick={() => setViewpoint(vp)}
                      className={`flex-1 rounded-2xl py-3 text-xs font-bold transition ${
                        viewpoint === vp
                          ? 'border-2 border-sky-600 bg-sky-50 text-sky-800'
                          : 'border border-slate-200 bg-white text-slate-600'
                      }`}
                    >
                      {formatViewpoint(vp, t)}
                    </button>
                  ))}
                </div>

                {camOpen && (
                  <div className="space-y-2.5 rounded-3xl border border-slate-200 bg-[#0F172A] p-2.5 shadow-lg">
                    <div className="relative overflow-hidden rounded-2xl bg-black">
                      <video
                        ref={liveVideoRef}
                        playsInline
                        muted
                        autoPlay
                        className="mx-auto block h-auto max-h-[380px] w-auto max-w-full bg-black object-contain"
                      />
                      {/* 상단 오버레이: 상태 + 전환/닫기 */}
                      <div className="absolute left-2.5 right-2.5 top-2.5 flex items-center justify-between gap-2">
                        <span
                          className={`rounded-full px-3 py-1 font-mono text-xs font-extrabold shadow ${
                            recording
                              ? 'bg-rose-600 text-white'
                              : countdownSec !== null
                                ? 'bg-amber-500 text-white'
                                : 'bg-black/65 text-emerald-300 backdrop-blur-sm'
                          }`}
                        >
                          {recording
                            ? `● REC ${recSec}s / 10s`
                            : countdownSec !== null
                              ? `${countdownSec}초 뒤 시작!`
                              : '핸즈프리 · 3초 후 10초 녹화'}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {!recording && countdownSec === null && (
                            <button
                              type="button"
                              onClick={() => void startInAppCamera(facing === 'environment' ? 'user' : 'environment')}
                              className="rounded-full bg-black/65 px-3 py-1 text-xs font-bold text-white backdrop-blur-sm"
                            >
                              {facing === 'environment' ? '셀카 전환' : '후면 전환'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={stopInAppCamera}
                            className="rounded-full bg-black/65 px-3 py-1 text-xs font-bold text-slate-200 backdrop-blur-sm"
                          >
                            닫기
                          </button>
                        </div>
                      </div>

                      {countdownSec !== null && (
                        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-black/45">
                          <span className="text-6xl font-black text-white drop-shadow-lg">{countdownSec}</span>
                          <span className="mt-2 rounded-full bg-black/70 px-3 py-1 text-xs font-bold text-emerald-300">
                            폰을 세우고 자세를 잡으세요!
                          </span>
                        </div>
                      )}

                      <div className="pointer-events-none absolute inset-4 top-12 rounded-xl border border-dashed border-emerald-400/70" />
                      <div className="pointer-events-none absolute bottom-2.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/70 px-3 py-1 text-[11px] font-semibold text-white">
                        동작과 사물이 프레임 안에 들어오게 맞춰주세요
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={toggleRecording}
                      className={`w-full rounded-2xl py-3.5 text-sm font-extrabold shadow-sm transition active:scale-[0.99] ${
                        recording
                          ? 'bg-rose-600 text-white'
                          : countdownSec !== null
                            ? 'bg-amber-500 text-white'
                            : 'bg-emerald-500 text-white hover:bg-emerald-600'
                      }`}
                    >
                      {recording
                        ? `■ 촬영 멈추기 (${recSec}초 / 10초 자동 종료)`
                        : countdownSec !== null
                          ? `준비 중 (${countdownSec}초) · 탭하면 취소`
                          : '● 핸즈프리 시작 (3초 후 10초 자동 녹화)'}
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-2">
                  {!camOpen && (
                    <button
                      type="button"
                      onClick={() => void startInAppCamera()}
                      className="flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 py-3.5 text-sm font-extrabold text-white shadow-sm hover:bg-emerald-700"
                    >
                      <Video className="h-4 w-4" />
                      {t.recordOneTake}
                    </button>
                  )}

                  {/* capture 속성 제거 + sr-only + label 직접 연결 (Pi Browser / Android WebView 호환) */}
                  <label className="flex cursor-pointer items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 py-3.5 text-xs font-bold text-slate-700 hover:bg-slate-100">
                    <input
                      type="file"
                      accept="video/*"
                      onChange={(e) => void handleVideoPick(e)}
                      className="sr-only"
                    />
                    <Upload className="h-4 w-4 text-sky-600" />
                    <span>{videoSelectedName ? `${videoSelectedName} (${durationSec}s)` : t.selectVideo}</span>
                  </label>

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

                {thumbUrl && (
                  <img
                    src={thumbUrl}
                    alt="Preview"
                    className="h-32 w-full rounded-2xl border border-slate-200 object-cover"
                  />
                )}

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
                  className="w-full rounded-2xl bg-emerald-600 py-3.5 text-sm font-extrabold text-white shadow-sm disabled:bg-slate-200 disabled:text-slate-400"
                >
                  {analyzing ? t.analyzing : t.analyzeSubmit}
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
                  className={`rounded-2xl p-3.5 text-xs leading-relaxed ${
                    latestClip.status === 'rejected'
                      ? 'border border-rose-200 bg-rose-50 text-rose-700'
                      : 'border border-sky-200 bg-sky-50 text-sky-800'
                  }`}
                >
                  {latestClip.status === 'rejected'
                    ? t.clipRejectedQuality
                    : t.clipPendingReward.replace('{ap}', `${((latestClip.rewardAp ?? 0) / 100).toFixed(2)} Pi`)}
                </p>

                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
                  <div className="mb-1 text-[11px] font-bold text-slate-500">{t.actionTraceTitle}</div>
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
                  className="w-full rounded-2xl bg-emerald-600 py-3.5 text-sm font-extrabold text-white"
                >
                  {t.navFeed} →
                </button>
              </div>
            )}
          </div>
        </div>
      )}

    </div>
  );
}
