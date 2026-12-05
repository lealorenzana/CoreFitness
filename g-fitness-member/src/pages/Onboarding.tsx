import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion, type Variants } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  Dumbbell,
  Flame,
  Heart,
  Target,
  Clock,
  Camera,
  ShieldCheck,
  Pencil,
  CheckCheck,
  X,
  RotateCcw,
} from 'lucide-react';
import MobileFrame from '../components/layout/MobileFrame';
import Avatar from '../components/ui/Avatar';
import InterestPicker from '../components/ui/InterestPicker';
import { CameraButton } from '../components/ui/CameraCapture';
import { cropPhoto } from '../components/ui/PhotoCropper';
import { uploadMyAvatar } from '../lib/api/avatars';
import { applyAccent } from '../lib/gymTheme';
import { loadColorMode } from '../lib/colorMode';
import { homeFor, type GymContext } from '../lib/gymContext';
import { ACTIVITY_BY_ID } from '../data/activities';
import { logout } from '../utils/auth';
import { errorMessage } from '../utils/errorMessage';
import {
  checkSetupSession,
  loadSetup,
  saveSetup,
  type SetupAnswers,
  type SetupSnapshot,
  type SetupLevel,
} from '../services/onboardingService';
import './onboarding.css';

const STEPS = ['Goals', 'Experience', 'Rhythm', 'Activities', 'Photo', 'Review'];
const GOALS = [
  { id: 'build-muscle', label: 'Build muscle', icon: Dumbbell, desc: 'Strength and muscle size' },
  { id: 'lose-weight', label: 'Lose weight', icon: Flame, desc: 'Your body composition goals' },
  { id: 'stay-fit', label: 'Stay fit', icon: Heart, desc: 'Keep movement in your routine' },
  { id: 'flexibility', label: 'Move better', icon: Target, desc: 'Mobility and flexibility' },
  { id: 'endurance', label: 'Build endurance', icon: Clock, desc: 'Stamina for longer sessions' },
];
const LEVELS: { id: SetupLevel; label: string; desc: string; tag: string }[] = [
  {
    id: 'beginner',
    label: 'Starting or returning',
    desc: 'Learning the basics, or getting back into a routine.',
    tag: 'Beginner',
  },
  {
    id: 'intermediate',
    label: 'Finding my stride',
    desc: 'I train regularly and know my way around a workout.',
    tag: 'Intermediate',
  },
  {
    id: 'advanced',
    label: 'Training with purpose',
    desc: 'I have an established routine and plenty of experience.',
    tag: 'Advanced',
  },
];
const RHYTHMS = [
  { id: '1', label: '1 day', bars: 1, desc: 'Make a start' },
  { id: '2-3', label: '2–3 days', bars: 3, desc: 'Build a routine' },
  { id: '4-5', label: '4–5 days', bars: 5, desc: 'Train regularly' },
  { id: '6-7', label: '6–7 days', bars: 7, desc: 'A frequent routine' },
];
const HEADINGS = [
  [
    'Your direction',
    'What brings you in?',
    'Choose one or more goals. This is a starting point you can change later.',
  ],
  [
    'Your starting point',
    'Meet yourself where you are.',
    'Choose what feels closest today. Your experience helps order class recommendations.',
  ],
  [
    'Your week',
    'Find a rhythm that fits.',
    'How many days would you like to make time for the gym? This does not book sessions or change your plan.',
  ],
  [
    'Your kind of training',
    'What do you enjoy?',
    'Pick at least one activity. These interests help us point you toward relevant classes.',
  ],
  [
    'A familiar face',
    'Make it feel like you.',
    'An optional photo helps the front desk and your coach recognise you. Your initials work too.',
  ],
  [
    'Ready when you are',
    'Your starting point.',
    'Check your choices before saving. You can come back from Settings to update them.',
  ],
];
const emptyAnswers: SetupAnswers = { goals: [], experience: null, schedule: null, interests: [] };
type StepMotion = { direction: number; reduced: boolean };
const stepMotion: Variants = {
  initial: ({ direction, reduced }: StepMotion) => ({
    opacity: reduced ? 1 : 0,
    x: reduced ? 0 : direction * 22,
  }),
  enter: ({ reduced }: StepMotion) => ({
    opacity: 1,
    x: 0,
    transition: { duration: reduced ? 0 : 0.24, ease: [0.22, 1, 0.36, 1] },
  }),
  exit: ({ direction, reduced }: StepMotion) => ({
    opacity: reduced ? 1 : 0,
    x: reduced ? 0 : direction * -14,
    transition: { duration: reduced ? 0 : 0.12 },
  }),
};

export default function Onboarding() {
  const navigate = useNavigate();
  const [snapshot, setSnapshot] = useState<SetupSnapshot | null>(null);
  const [answers, setAnswers] = useState<SetupAnswers>(emptyAnswers);
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState(1);
  const [transitioning, setTransitioning] = useState(false);
  const reducedMotion = useReducedMotion();
  const [visited, setVisited] = useState(0);
  const [reviewEdit, setReviewEdit] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [confirmLater, setConfirmLater] = useState(false);
  const [photo, setPhoto] = useState<File | null>(null);
  const photoPreview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [uploadedPhoto, setUploadedPhoto] = useState<string | null>(null);
  const [done, setDone] = useState<{ gym: GymContext; skipped: boolean } | null>(null);
  const [online, setOnline] = useState(navigator.onLine);
  const saving = useRef(false);
  const picking = useRef(false);
  const photoInput = useRef<HTMLInputElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const leaveDialog = useRef<HTMLDialogElement>(null);
  const focusStep = useCallback((node: HTMLHeadingElement | null) => {
    heading.current = node;
    node?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const value = await loadSetup();
        await loadColorMode();
        if (!alive) return;
        if (value.gym) applyAccent(value.gym.accent, value.gym.accentAction);
        setSnapshot(value);
        setAnswers({
          ...value.answers,
          goals: value.answers.goals.filter((id) => GOALS.some((g) => g.id === id)),
          schedule: RHYTHMS.some((r) => r.id === value.answers.schedule) ? value.answers.schedule : null,
        });
      } catch (err) {
        if (alive) setLoadError(errorMessage(err, 'Could not read your saved setup.'));
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [retry]);

  useEffect(() => {
    return () => {
      if (photoPreview) URL.revokeObjectURL(photoPreview);
    };
  }, [photoPreview]);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  useEffect(() => {
    content.current?.scrollTo({ top: 0, behavior: 'instant' });
    heading.current?.focus({ preventScroll: true });
  }, [step, loading, done]);
  useEffect(() => {
    const dialog = leaveDialog.current;
    if (!dialog) return;
    if (confirmLater && !dialog.open) dialog.showModal();
    else if (!confirmLater && dialog.open) dialog.close();
  }, [confirmLater]);

  const move = (next: number) => {
    if (busy || photoBusy || transitioning || next === step) return;
    setSaveError(null);
    setDirection(next > step ? 1 : -1);
    setTransitioning(true);
    setStep(next);
    setVisited((v) => Math.max(v, next));
  };
  const pickPhoto = async (file: File | undefined) => {
    if (!file || picking.current || saving.current) return;
    setPhotoError(null);
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setPhotoError('Choose a JPEG, PNG or WebP image.');
      return;
    }
    if (file.size > 16 * 1024 * 1024) {
      setPhotoError('Choose a photo smaller than 16 MB.');
      return;
    }
    picking.current = true;
    setPhotoBusy(true);
    try {
      const cropped = await cropPhoto(file, {
        aspect: 1,
        shape: 'round',
        title: 'Your profile photo',
        maxSide: 1200,
      });
      if (cropped) setPhoto(cropped);
    } catch (err) {
      setPhotoError(errorMessage(err, 'Could not prepare that photo. Try a different image.'));
    } finally {
      picking.current = false;
      setPhotoBusy(false);
    }
  };
  const valid =
    step === 0
      ? answers.goals.length > 0
      : step === 1
        ? !!answers.experience
        : step === 2
          ? !!answers.schedule
          : step === 3
            ? answers.interests.length > 0
            : true;
  const completeAnswers = !!answers.experience && answers.interests.length > 0;
  const finish = async (skip = false) => {
    if (!snapshot || saving.current || photoBusy) return;
    saving.current = true;
    setBusy(true);
    setSaveError(null);
    setConfirmLater(false);
    try {
      if (!navigator.onLine) throw new Error('Connect to the internet to save. Your choices are still here.');
      await checkSetupSession(snapshot);
      if (!skip && photo) {
        const { publicUrl } = await uploadMyAvatar(photo);
        setUploadedPhoto(publicUrl);
        setPhoto(null);
      }
      const gym = await saveSetup(snapshot, answers, skip);
      setDone({ gym, skipped: skip });
    } catch (err) {
      setSaveError(errorMessage(err, 'Your setup could not be saved. Please try again.'));
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };
  const exit = async (gym = done?.gym ?? snapshot?.gym) => {
    if (saving.current) return;
    if (gym?.status === 'active') {
      navigate(homeFor(gym.role) ?? '/choose-gym', { replace: true });
      return;
    }
    if (!gym) {
      navigate('/choose-gym', { replace: true });
      return;
    }
    saving.current = true;
    setBusy(true);
    try {
      await logout();
      navigate('/login', { replace: true, state: { pendingApproval: gym.status === 'pending_approval' } });
    } catch (err) {
      setSaveError(errorMessage(err, 'Could not sign out. Please try again.'));
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };
  const next = () => {
    if (!valid || busy || photoBusy) return;
    move(reviewEdit ? 5 : step + 1);
    setReviewEdit(false);
  };
  const edit = (index: number) => {
    setReviewEdit(true);
    move(index);
  };
  const visiblePhoto = photo ? photoPreview : (uploadedPhoto ?? snapshot?.photoUrl ?? null);
  const reviewRows = [
    {
      label: 'Goals',
      value:
        answers.goals
          .map((id) => GOALS.find((g) => g.id === id)?.label)
          .filter(Boolean)
          .join(' · ') || 'Decide later',
    },
    { label: 'Experience', value: LEVELS.find((l) => l.id === answers.experience)?.tag ?? 'Not chosen' },
    {
      label: 'Weekly rhythm',
      value: RHYTHMS.find((r) => r.id === answers.schedule)?.label
        ? `${RHYTHMS.find((r) => r.id === answers.schedule)!.label} per week`
        : 'Decide later',
    },
    {
      label: 'Activities',
      value: answers.interests.map((id) => ACTIVITY_BY_ID.get(id)?.label ?? id).join(' · ') || 'Not chosen',
    },
    {
      label: 'Profile photo',
      value: photo
        ? 'New photo ready to save'
        : visiblePhoto
          ? 'Using your saved photo'
          : 'Using your initials',
    },
  ];
  const later = () => {
    if (snapshot?.completed) {
      navigate('/member/settings?section=account');
      return;
    }
    void finish(true);
  };

  return (
    <MobileFrame>
      <main className="ob-page" aria-label="Member setup">
        <div className="ob-layout">
          <aside className="ob-sidebar" aria-label="About member setup">
            <div className="ob-sidebar-top">
              <Dumbbell size={24} aria-hidden />
              <span>{snapshot?.gym?.gymName ?? 'Member setup'}</span>
            </div>
            <div>
              <span className="ob-eyebrow">Your gym. Your pace.</span>
              <h2>
                A starting point
                <br />
                that feels like you.
              </h2>
              <p>A few choices for your member profile, with room to change as you go.</p>
            </div>
            <div className="ob-sidebar-bottom">
              <ShieldCheck size={19} aria-hidden />
              <span>
                Finish to save your choices.
                <br />
                Edit them later in Settings.
              </span>
            </div>
          </aside>
          <div
            className="ob-workspace"
            data-transitioning={transitioning || undefined}
            aria-busy={busy || transitioning}
          >
            <header className="ob-header">
              <div className="ob-brand">
                <span className="ob-brand-mark">
                  <Dumbbell size={20} aria-hidden />
                </span>
                <span>
                  <small>{snapshot?.completed ? 'Your preferences' : 'Member setup'}</small>
                  <strong>{snapshot?.gym?.gymName ?? 'Your member profile'}</strong>
                </span>
              </div>
              {!loading && snapshot && !done && (
                <button
                  type="button"
                  className="ob-icon-button"
                  aria-label={snapshot.completed ? 'Cancel changes' : 'Set up later'}
                  onClick={() => setConfirmLater(true)}
                  disabled={busy || photoBusy || transitioning}
                >
                  <X size={19} aria-hidden />
                </button>
              )}
            </header>
            {!loading && snapshot?.gym?.role === 'member' && !done && (
              <nav className="ob-progress" aria-label="Setup steps">
                {STEPS.map((label, i) => (
                  <button
                    key={label}
                    type="button"
                    aria-label={`${i + 1}. ${label}`}
                    aria-current={i === step ? 'step' : undefined}
                    data-past={i < step || undefined}
                    disabled={i > visited || busy || photoBusy || transitioning}
                    onClick={() => {
                      setReviewEdit(false);
                      move(i);
                    }}
                  >
                    <span />
                    <small>{label}</small>
                  </button>
                ))}
              </nav>
            )}
            <div ref={content} className="ob-content">
              {loading ? (
                <div className="ob-loading" role="status">
                  <span className="ob-eyebrow">Member setup</span>
                  <h1>Getting your starting point ready.</h1>
                  <p>Reading your saved preferences.</p>
                  <div className="ob-skeleton" />
                  <div className="ob-skeleton" />
                  <div className="ob-skeleton" />
                </div>
              ) : loadError ? (
                <section className="ob-state">
                  <span className="ob-eyebrow">Let’s try that again</span>
                  <h1 ref={heading} tabIndex={-1}>
                    Your setup could not load.
                  </h1>
                  <p role="alert">{loadError}</p>
                  <button
                    className="ob-primary"
                    onClick={() => {
                      setLoadError(null);
                      setLoading(true);
                      setRetry((n) => n + 1);
                    }}
                  >
                    <RotateCcw size={17} aria-hidden />
                    Try again
                  </button>
                  <button className="ob-text-button" onClick={() => navigate('/login')}>
                    Back to sign-in
                  </button>
                </section>
              ) : snapshot && snapshot.gym?.role !== 'member' ? (
                <section className="ob-state">
                  <span className="ob-eyebrow">Your account</span>
                  <h1 ref={heading} tabIndex={-1}>
                    Choose your member gym.
                  </h1>
                  <p>Member setup belongs to the gym where you are a member.</p>
                  <button className="ob-primary" onClick={() => navigate('/choose-gym')}>
                    Choose gym
                    <ArrowRight size={17} aria-hidden />
                  </button>
                </section>
              ) : done ? (
                <section className="ob-state ob-success">
                  <span className="ob-success-mark">
                    <CheckCheck size={30} aria-hidden />
                  </span>
                  <span className="ob-eyebrow">
                    {done.skipped ? 'You can come back anytime' : 'Saved to your account'}
                  </span>
                  <h1 ref={heading} tabIndex={-1}>
                    {done.skipped ? 'Start when you’re ready.' : 'Your starting point is set.'}
                  </h1>
                  <p>
                    {done.gym.status === 'pending_approval'
                      ? 'Your setup is saved. Your gym still needs to approve your membership before you can use the member app.'
                      : done.gym.status !== 'active'
                        ? 'Your setup is saved. Check with the front desk about your account access.'
                        : done.skipped
                          ? 'Your existing preferences are unchanged. Find this setup again in Settings under Account & app.'
                          : 'Your experience and activities can help shape class recommendations. Update your preferences anytime in Settings.'}
                  </p>
                  <div className="ob-saved-line">
                    <ShieldCheck size={18} aria-hidden />
                    <span>
                      {snapshot?.gym?.gymName ?? 'Your gym'}
                      <small>No bookings or payments were created.</small>
                    </span>
                  </div>
                </section>
              ) : (
                snapshot && (
                  <AnimatePresence
                    mode="wait"
                    initial={false}
                    custom={{ direction, reduced: !!reducedMotion }}
                  >
                    <motion.div
                      className="ob-step"
                      key={step}
                      custom={{ direction, reduced: !!reducedMotion }}
                      variants={stepMotion}
                      initial="initial"
                      animate="enter"
                      exit="exit"
                      onAnimationComplete={(definition) => {
                        if (definition === 'enter') {
                          setTransitioning(false);
                          heading.current?.focus({ preventScroll: true });
                        }
                      }}
                    >
                      <div className="ob-step-heading">
                        <span className="ob-eyebrow">
                          {String(step + 1).padStart(2, '0')} / {HEADINGS[step][0]}
                        </span>
                        <h1 ref={focusStep} tabIndex={-1}>
                          {HEADINGS[step][1]}
                        </h1>
                        <p>{HEADINGS[step][2]}</p>
                      </div>
                      {step === 0 && (
                        <>
                          <div className="ob-goals" role="group" aria-label="Fitness goals">
                            {GOALS.map(({ id, label, icon: Icon, desc }) => (
                              <button
                                key={id}
                                type="button"
                                className="ob-goal"
                                aria-pressed={answers.goals.includes(id)}
                                onClick={() =>
                                  setAnswers((a) => ({
                                    ...a,
                                    goals: a.goals.includes(id)
                                      ? a.goals.filter((g) => g !== id)
                                      : [...a.goals, id],
                                  }))
                                }
                              >
                                <span className="ob-choice-top">
                                  <span className="ob-choice-icon">
                                    <Icon size={20} aria-hidden />
                                  </span>
                                  <span className="ob-check" aria-hidden>
                                    {answers.goals.includes(id) && <Check size={13} />}
                                  </span>
                                </span>
                                <strong>{label}</strong>
                                <small>{desc}</small>
                              </button>
                            ))}
                          </div>
                          <p className="ob-help" role="status">
                            {answers.goals.length
                              ? `${answers.goals.length} goal${answers.goals.length === 1 ? '' : 's'} selected`
                              : 'Choose what matters to you, or decide later.'}
                          </p>
                        </>
                      )}
                      {step === 1 && (
                        <fieldset className="ob-levels">
                          <legend className="sr-only">Training experience</legend>
                          {LEVELS.map((l, i) => (
                            <label className="ob-level" key={l.id}>
                              <input
                                type="radio"
                                name="experience"
                                value={l.id}
                                checked={answers.experience === l.id}
                                onChange={() => setAnswers((a) => ({ ...a, experience: l.id }))}
                              />
                              <span className="ob-level-index" aria-hidden>
                                {String(i + 1).padStart(2, '0')}
                              </span>
                              <span>
                                <small>{l.tag}</small>
                                <strong>{l.label}</strong>
                                <p>{l.desc}</p>
                              </span>
                              <span className="ob-check" aria-hidden>
                                {answers.experience === l.id && <Check size={13} />}
                              </span>
                            </label>
                          ))}
                        </fieldset>
                      )}
                      {step === 2 && (
                        <>
                          <fieldset className="ob-rhythms">
                            <legend className="sr-only">Days per week</legend>
                            {RHYTHMS.map((r) => (
                              <label className="ob-rhythm" key={r.id}>
                                <input
                                  type="radio"
                                  name="rhythm"
                                  value={r.id}
                                  checked={answers.schedule === r.id}
                                  onChange={() => setAnswers((a) => ({ ...a, schedule: r.id }))}
                                />
                                <span className="ob-week-bars" aria-hidden>
                                  {Array.from({ length: 7 }, (_, i) => (
                                    <i data-on={i < r.bars || undefined} key={i} />
                                  ))}
                                </span>
                                <strong>{r.label}</strong>
                                <small>per week</small>
                                <span>{r.desc}</span>
                              </label>
                            ))}
                          </fieldset>
                          <div className="ob-note">
                            <Clock size={17} aria-hidden />
                            <p>
                              A preference, not a booking. Your class availability and membership limits still
                              apply.
                            </p>
                          </div>
                        </>
                      )}
                      {step === 3 && (
                        <div className="ob-activities">
                          <InterestPicker
                            selected={answers.interests}
                            onChange={(interests) => setAnswers((a) => ({ ...a, interests }))}
                          />
                          {answers.interests.length > 0 && (
                            <div className="ob-selected-activities">
                              <span className="ob-eyebrow">Your picks</span>
                              <div>
                                {answers.interests.map((id) => (
                                  <button
                                    type="button"
                                    key={id}
                                    onClick={() =>
                                      setAnswers((a) => ({
                                        ...a,
                                        interests: a.interests.filter((x) => x !== id),
                                      }))
                                    }
                                    aria-label={`Remove ${ACTIVITY_BY_ID.get(id)?.label ?? id}`}
                                  >
                                    {ACTIVITY_BY_ID.get(id)?.label ?? id}
                                    <X size={12} aria-hidden />
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                      {step === 4 && (
                        <>
                          <div className="ob-photo-stage">
                            <span className="ob-photo-preview" aria-busy={photoBusy}>
                              <Avatar name={snapshot.name} photoUrl={visiblePhoto} size={104} zoom={false} />
                            </span>
                            <strong>{snapshot.name || 'Your profile photo'}</strong>
                            <small>
                              {photo
                                ? 'Ready to upload when you finish setup'
                                : visiblePhoto
                                  ? 'Your saved profile photo'
                                  : 'Your initials will appear until you add a photo'}
                            </small>
                          </div>
                          <div className="ob-photo-actions">
                            <button
                              className="ob-secondary"
                              type="button"
                              disabled={photoBusy}
                              onClick={() => photoInput.current?.click()}
                            >
                              <Camera size={17} aria-hidden />
                              {photoBusy
                                ? 'Preparing photo…'
                                : visiblePhoto
                                  ? 'Choose another photo'
                                  : 'Choose a photo'}
                            </button>
                            {!photoBusy && (
                              <CameraButton
                                facing="user"
                                title="Your profile photo"
                                onFile={(file) => void pickPhoto(file)}
                                className="ob-secondary"
                              />
                            )}
                          </div>
                          <input
                            ref={photoInput}
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              void pickPhoto(file);
                            }}
                            disabled={photoBusy}
                            className="sr-only"
                            aria-label="Upload profile photo"
                          />
                          {photo && (
                            <button
                              className="ob-text-button"
                              type="button"
                              onClick={() => {
                                setPhoto(null);
                              }}
                            >
                              Undo new photo
                            </button>
                          )}
                          {photoError && (
                            <p className="ob-error" role="alert">
                              {photoError}
                            </p>
                          )}
                          <p className="ob-help">
                            JPEG, PNG or WebP, up to 16 MB. Crop it before saving. Your new photo uploads only
                            when you finish.
                          </p>
                        </>
                      )}
                      {step === 5 && (
                        <>
                          <div className="ob-review-profile">
                            <Avatar name={snapshot.name} photoUrl={visiblePhoto} size={45} zoom={false} />
                            <span>
                              <strong>{snapshot.name || 'Your member profile'}</strong>
                              <small>{snapshot.gym?.gymName}</small>
                            </span>
                          </div>
                          <div className="ob-review">
                            {reviewRows.map((r, i) => (
                              <button
                                key={r.label}
                                type="button"
                                onClick={() => edit(i)}
                                aria-label={`Edit ${r.label}`}
                              >
                                <span>
                                  <small>{r.label}</small>
                                  <strong>{r.value}</strong>
                                </span>
                                <Pencil size={15} aria-hidden />
                              </button>
                            ))}
                          </div>
                          {!completeAnswers && (
                            <p className="ob-error">
                              Choose your experience and at least one activity to finish. Use Edit to fill
                              them in.
                            </p>
                          )}
                          <div className="ob-note">
                            <ShieldCheck size={18} aria-hidden />
                            <p>
                              Saved on your account. Goals and rhythm keep your starting preferences; they do
                              not create a training plan or book a session.
                            </p>
                          </div>
                        </>
                      )}
                    </motion.div>
                  </AnimatePresence>
                )
              )}
            </div>
            {!loading && snapshot?.gym?.role === 'member' && (
              <footer className="ob-footer">
                {!online && (
                  <p className="ob-error" role="status">
                    You are offline. You can keep choosing; connect before saving.
                  </p>
                )}
                {saveError && (
                  <div className="ob-error" role="alert">
                    {saveError}
                    {uploadedPhoto && (
                      <small>Your photo was saved. Retry to finish saving your answers.</small>
                    )}
                  </div>
                )}
                {done ? (
                  <button type="button" className="ob-primary" onClick={() => void exit()} disabled={busy}>
                    {busy ? 'Opening…' : done.gym.status === 'active' ? 'Open my gym' : 'Return to sign-in'}
                    <ArrowRight size={18} aria-hidden />
                  </button>
                ) : (
                  <>
                    <div className="ob-footer-main">
                      {step > 0 && (
                        <button
                          type="button"
                          className="ob-back"
                          aria-label="Previous step"
                          onClick={() => {
                            setReviewEdit(false);
                            move(step - 1);
                          }}
                          disabled={busy || photoBusy || transitioning}
                        >
                          <ArrowLeft size={18} aria-hidden />
                        </button>
                      )}
                      <button
                        type="button"
                        className="ob-primary"
                        disabled={
                          busy ||
                          photoBusy ||
                          transitioning ||
                          (step === 5 ? !completeAnswers || !online : !valid)
                        }
                        onClick={() => (step === 5 ? void finish() : next())}
                      >
                        {busy
                          ? 'Saving your setup…'
                          : step === 5
                            ? snapshot.completed
                              ? 'Save preferences'
                              : 'Finish setup'
                            : reviewEdit
                              ? 'Back to review'
                              : step === 4
                                ? 'Review my setup'
                                : 'Continue'}
                        {!busy &&
                          (step === 5 ? (
                            <Check size={18} aria-hidden />
                          ) : (
                            <ArrowRight size={18} aria-hidden />
                          ))}
                      </button>
                    </div>
                    {step === 0 || step === 2 ? (
                      <button
                        type="button"
                        className="ob-text-button"
                        disabled={busy || photoBusy || transitioning}
                        onClick={() => {
                          setAnswers((a) => ({ ...a, ...(step === 0 ? { goals: [] } : { schedule: null }) }));
                          move(reviewEdit ? 5 : step + 1);
                          setReviewEdit(false);
                        }}
                      >
                        Decide later
                        <ChevronRight size={13} aria-hidden />
                      </button>
                    ) : step === 4 ? (
                      <button
                        type="button"
                        className="ob-text-button"
                        disabled={busy || photoBusy || transitioning}
                        onClick={next}
                      >
                        Continue {photo ? 'with this photo' : 'without a new photo'}
                        <ChevronRight size={13} aria-hidden />
                      </button>
                    ) : (
                      <p className="ob-footer-hint">
                        {step === 1
                          ? 'Choose one experience level to continue'
                          : step === 3
                            ? 'Pick at least one activity to continue'
                            : 'Your choices stay editable in Settings'}
                      </p>
                    )}
                  </>
                )}
              </footer>
            )}
          </div>
        </div>
        <dialog
          ref={leaveDialog}
          className="ob-dialog"
          aria-labelledby="ob-leave-title"
          aria-describedby="ob-leave-description"
          onCancel={(e) => {
            e.preventDefault();
            setConfirmLater(false);
          }}
        >
          <span className="ob-eyebrow">Your setup</span>
          <h2 id="ob-leave-title">{snapshot?.completed ? 'Leave without saving' : 'Set up later'}</h2>
          <p id="ob-leave-description">
            {saveError
              ? 'Some changes may already be saved. Leaving keeps any confirmed changes and discards the remaining choices and new photo.'
              : snapshot?.completed
                ? 'Your saved preferences stay as they are. The changes in this setup will be discarded.'
                : 'You can return to setup from Settings. The choices and new photo in this setup will not be saved.'}
          </p>
          <div className="ob-dialog-actions">
            <button type="button" className="ob-primary" onClick={() => setConfirmLater(false)}>
              Keep setting up
            </button>
            <button
              type="button"
              className="ob-secondary"
              disabled={busy || photoBusy || transitioning}
              onClick={later}
            >
              {snapshot?.completed ? 'Discard changes' : 'Set up later'}
            </button>
          </div>
        </dialog>
      </main>
    </MobileFrame>
  );
}
