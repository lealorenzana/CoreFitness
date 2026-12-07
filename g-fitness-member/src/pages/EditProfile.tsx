import { useState, useEffect, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowCounterClockwise, Camera, Lifebuoy } from '@phosphor-icons/react';
import { toast } from '../components/ui/Toast';
import { errorMessage } from '../utils/errorMessage';
import { getMyProfile, updateMyProfile } from '../lib/api/profiles';
import { getMemberProfile, isPhoneTaken, updateMemberProfile } from '../lib/api/members';
import { Field, TextInput, FieldError } from '../components/ui/Field';
import Avatar from '../components/ui/Avatar';
import BirthDateField from '../components/ui/BirthDateField';
import { uploadMyAvatar, removeMyAvatar } from '../lib/api/avatars';
import { ageFrom, birthDateProblem, GENDER_OPTIONS, PHONE_RE, RELATIONSHIPS } from '../utils/profileRules';
import { Page, PageTitle } from '../components/ui/page';
import { Chip, NocButton, ProgressBar } from '../components/ui/noc';
import { RecordRow, RecordSection } from '../components/account/record';
import { realEmail } from '../lib/api/logins';
import './sessions.css';
import './account-settings.css';
import { SkeletonList } from '../components/ui/Skeleton';
import { cropPhoto } from '../components/ui/PhotoCropper';
import { CameraButton } from '../components/ui/CameraCapture';
import PlacePicker from '../components/ui/PlacePicker';

/**
 * Edit profile (reworked 2026-09-19).
 *
 * **Everything you gave at sign-up, editable** — name and phone (`profiles`),
 * and birth date, gender, address and emergency contact (`member_profiles`).
 * The last four were collected by Register and shown to the front desk in the
 * member drawer, but a member could never change them afterwards: a new number
 * for your emergency contact had to be phoned in, if anyone thought to.
 *
 * The rules are Register's (`utils/profileRules.ts`), so the two screens cannot
 * disagree again — they did: this screen demanded "+63 XXX XXX XXXX" and a phone
 * at all, so a member registered without one could not save any change here.
 *
 * The password fields that duplicated Change password are gone; that screen and
 * Change email are one tap away. Saving is a bar that appears only while there
 * are changes, so a long form never hides its Save below the fold.
 */

type Form = {
  firstName: string; lastName: string; phone: string;
  dateOfBirth: string; gender: string; address: string;
  emergencyName: string; emergencyPhone: string; emergencyRelationship: string;
};

const EMPTY: Form = {
  firstName: '', lastName: '', phone: '', dateOfBirth: '', gender: '', address: '',
  emergencyName: '', emergencyPhone: '', emergencyRelationship: '',
};


export default function EditProfile() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [memberId, setMemberId] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [saved, setSaved] = useState<Form | null>(null);
  const [form, setForm] = useState<Form>(EMPTY);
  const [photo, setPhoto] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  useEffect(() => {
    if (!saved || params.get('field') !== 'phone') return;
    const input = document.getElementById('profile-contact-phone');
    input?.focus({ preventScroll: true });
    input?.scrollIntoView({ block: 'center', behavior: 'instant' });
  }, [saved, params]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const profile = await getMyProfile();
        if (!profile) throw new Error('Your profile could not be loaded.');
        // A failed read must not turn saved personal fields into blank values on save.
        const member = await getMemberProfile(profile.id);
        if (cancelled) return;
        const m = member?.member;
        const loaded: Form = {
          firstName: profile.first_name ?? '', lastName: profile.last_name ?? '', phone: profile.phone ?? '',
          dateOfBirth: m?.date_of_birth ?? '', gender: m?.gender ?? '', address: m?.address ?? '',
          emergencyName: m?.emergency_contact_name ?? '', emergencyPhone: m?.emergency_contact_phone ?? '',
          emergencyRelationship: m?.emergency_contact_relationship ?? '',
        };
        setMemberId(profile.id);
        setEmail(profile.email);
        setPhoto(profile.photo_url ?? null);
        setSaved(loaded);
        setForm(loaded);
      } catch (err) {
        if (!cancelled) setLoadError(errorMessage(err, 'Your profile could not be loaded.'));
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const set = (k: keyof Form, v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: '' }));
  };

  const dirty = saved != null && (Object.keys(form) as (keyof Form)[]).some((k) => form[k].trim() !== saved[k].trim());

  // How complete the record is — the fields the desk relies on, photo included.
  const completeness = useMemo(() => {
    const checks: [string, boolean][] = [
      ['a photo', !!photo],
      ['your phone', !!form.phone.trim()],
      ['your birth date', !!form.dateOfBirth],
      ['your address', !!form.address.trim()],
      ['an emergency contact', !!form.emergencyName.trim() && !!form.emergencyPhone.trim()],
    ];
    const done = checks.filter(([, ok]) => ok).length + 1; // the name is always there
    return { fraction: done / (checks.length + 1), missing: checks.filter(([, ok]) => !ok).map(([k]) => k) };
  }, [form, photo]);

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    void applyPhotoFile(file);
  };
  const applyPhotoFile = async (file: File | undefined) => {
    const picked = file ? await cropPhoto(file, { aspect: 1, shape: 'round', title: 'Your profile photo' }) : null;
    if (!picked) return;
    setPhotoBusy(true);
    try {
      // Uploads on pick — the member sees the stored image, not a preview.
      const { publicUrl } = await uploadMyAvatar(picked);
      setPhoto(publicUrl);
      toast.success('Photo updated');
    } catch (err) {
      toast.error(errorMessage(err, 'Could not upload that photo'));
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleRemovePhoto = async () => {
    setPhotoBusy(true);
    try {
      await removeMyAvatar();
      setPhoto(null);
      toast.success('Photo removed');
    } catch (err) {
      toast.error(errorMessage(err, 'Could not remove that photo'));
    } finally {
      setPhotoBusy(false);
    }
  };

  const validate = async (): Promise<boolean> => {
    const e: Record<string, string> = {};
    if (!form.firstName.trim()) e.firstName = 'First name is required';
    if (!form.lastName.trim()) e.lastName = 'Last name is required';
    if (form.phone.trim()) {
      if (!PHONE_RE.test(form.phone.trim())) e.phone = 'That phone number does not look right';
      else if (form.phone.trim() !== (saved?.phone ?? '').trim() && await isPhoneTaken(form.phone))
        e.phone = 'That number is already on another account. Ask the front desk if it is yours.';
    }
    if (form.dateOfBirth) {
      const p = birthDateProblem(form.dateOfBirth);
      if (p) e.dateOfBirth = p;
    }
    if (form.emergencyPhone.trim() && !PHONE_RE.test(form.emergencyPhone.trim()))
      e.emergencyPhone = 'That number does not look right';
    if (form.emergencyPhone.trim() && !form.emergencyName.trim()) e.emergencyName = 'Whose number is it?';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const save = async () => {
    if (!memberId || !saved) return;
    setSaving(true);
    try {
      if (!(await validate())) {
        toast.error('Please fix the highlighted fields');
        return;
      }
      const t = (v: string) => v.trim() || null;
      let how: 'sent' | 'queued' = 'sent';
      if (form.firstName !== saved.firstName || form.lastName !== saved.lastName || form.phone !== saved.phone) {
        how = await updateMyProfile({ first_name: form.firstName.trim(), last_name: form.lastName.trim(), phone: t(form.phone) });
      }
      if ((await updateMemberProfile(memberId, {
        date_of_birth: form.dateOfBirth || null,
        gender: form.gender || null,
        address: t(form.address),
        emergency_contact_name: t(form.emergencyName),
        emergency_contact_phone: t(form.emergencyPhone),
        emergency_contact_relationship: t(form.emergencyRelationship),
      })) === 'queued') how = 'queued';
      setSaved(form);
      // With no signal it waits on the phone (lib/outbox.ts) — the desk does not see it yet.
      if (how === 'queued') toast.info('Saved on this phone. It goes when you are back online.');
      else toast.success('Saved. The front desk sees the new details.');
    } catch (err) {
      toast.error(errorMessage(err, 'Could not save your profile'));
    } finally {
      setSaving(false);
    }
  };

  /** An error edge in the action colour — the design system has no red. */
  const edge = (key: string) => (errors[key] ? { borderColor: 'var(--color-secondary)' } : undefined);
  const age = form.dateOfBirth ? ageFrom(form.dateOfBirth) : null;

  const pageClass = 'sessions-page profile-record-page account-settings-page';
  const changedCount = saved ? (Object.keys(form) as (keyof Form)[]).filter((k) => form[k].trim() !== saved[k].trim()).length : 0;

  if (loadError) {
    return (
      <Page className={pageClass}>
        <PageTitle back hub={false} fallback="/member/profile" title="Edit profile" />
        <div className="pr-read-error" role="alert">
          <p>{loadError}</p>
          <button type="button" onClick={() => navigate(0)}>Try again</button>
        </div>
      </Page>
    );
  }
  if (!saved) return <Page className={pageClass}><PageTitle back hub={false} fallback="/member/profile" title="Edit profile" /><SkeletonList count={4} /></Page>;

  return (
    <Page className={pageClass}>
      <PageTitle back hub={false} fallback="/member/profile" title="Edit profile" />
      <article className="pr-document" aria-labelledby="pr-doc-title">
        {/* ── Photo and completeness ── */}
        <header className="pr-head pr-head-ruled">
          <p className="pr-kind">Member profile</p>
          <div className="pr-identity">
            <label htmlFor="photo-upload" className="relative flex-none cursor-pointer noc-press" aria-label="Choose a profile photo"
              style={{ opacity: photoBusy ? 0.5 : 1 }}>
              <Avatar name={`${form.firstName} ${form.lastName}`.trim()} photoUrl={photo} size={60} zoom={false} />
              <span className="absolute grid place-items-center" aria-hidden style={{
                right: -3, bottom: -3, width: 24, height: 24, borderRadius: 12,
                background: 'var(--color-secondary)', color: 'var(--color-bg)', border: '2px solid var(--color-bg)',
              }}>
                <Camera size={12} weight="fill" />
              </span>
            </label>
            <input id="photo-upload" type="file" accept="image/jpeg,image/png,image/webp" onChange={handlePhotoChange}
              disabled={photoBusy} className="hidden" />
            <div className="min-w-0">
              <h2 id="pr-doc-title">{`${form.firstName} ${form.lastName}`.trim() || 'Your name'}</h2>
              <p className="truncate">{realEmail(email) ?? 'You sign in with your username'}</p>
            </div>
            <div className="pr-photo-actions">
              <label htmlFor="photo-upload">{photoBusy ? 'Uploading…' : photo ? 'Change photo' : 'Add a photo'}</label>
              {!photoBusy && <CameraButton facing="user" title="Your profile photo" onFile={(f) => void applyPhotoFile(f)}
                className="inline-flex items-center gap-1" />}
              {photo && !photoBusy && (
                <button type="button" className="pr-photo-remove" onClick={() => void handleRemovePhoto()}>Remove</button>
              )}
            </div>
          </div>
          <ProgressBar style={{ marginTop: 16 }} fraction={completeness.fraction} tone={completeness.missing.length ? 'action' : 'structure'} />
          <p className="pr-intro">
            {completeness.missing.length === 0
              ? 'Complete. The front desk has everything it needs.'
              : `Still missing: ${completeness.missing.join(', ')}.`}
          </p>
          {dirty && <p className="pr-unsaved" role="status">You have unsaved changes. Save them at the end of this page.</p>}
        </header>

        {/* The sections on one card in the gym's colour, deepening all the way down (owner, 2026-12-07). */}
        <div className="pr-gym-panel">
        <RecordSection id="name" number="01" title="Name">
          <div className="pr-body">
            <div className="grid" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
              <div>
                <Field label="First name">
                  <TextInput autoComplete="given-name" value={form.firstName} onChange={(e) => set('firstName', e.target.value)} style={edge('firstName')} />
                </Field>
                {errors.firstName && <FieldError>{errors.firstName}</FieldError>}
              </div>
              <div>
                <Field label="Last name">
                  <TextInput autoComplete="family-name" value={form.lastName} onChange={(e) => set('lastName', e.target.value)} style={edge('lastName')} />
                </Field>
                {errors.lastName && <FieldError>{errors.lastName}</FieldError>}
              </div>
            </div>
          </div>
        </RecordSection>

        <RecordSection id="about" number="02" title="About you">
          <div className="pr-body">
            <div>
              <BirthDateField value={form.dateOfBirth} onChange={(v) => set('dateOfBirth', v)} />
              {errors.dateOfBirth && <FieldError>{errors.dateOfBirth}</FieldError>}
              {age != null && age >= 0 && <p className="pr-section-note">{age} years old</p>}
            </div>
            <div>
              <p style={{ fontSize: 12.5, marginBottom: 8, color: 'var(--color-text-secondary)' }}>Gender</p>
              <div className="flex flex-wrap" style={{ gap: 8 }}>
                {GENDER_OPTIONS.map((g) => (
                  <Chip key={g.value} label={g.label} on={form.gender === g.value} onClick={() => set('gender', form.gender === g.value ? '' : g.value)} />
                ))}
              </div>
            </div>
          </div>
        </RecordSection>

        <RecordSection id="contact" number="03" title="Contact">
          <div className="pr-body">
            <div>
              <Field label="Phone number" hint="The desk uses it for your membership: renewals, freezes, a class moved.">
                <TextInput id="profile-contact-phone" type="tel" autoComplete="tel" inputMode="tel" value={form.phone} placeholder="0917 123 4567"
                  onChange={(e) => set('phone', e.target.value)} style={edge('phone')} />
              </Field>
              {errors.phone && <FieldError>{errors.phone}</FieldError>}
            </div>
            <Field label="Address" hint="Optional." as="div">
              <PlacePicker value={form.address} onChange={(v) => set('address', v)} />
            </Field>
          </div>
        </RecordSection>

        <RecordSection id="emergency" number="04" title="Emergency contact">
          <p className="pr-section-note">Who the gym calls if something happens.</p>
          <div className="pr-body">
            <div className="grid" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
              <div>
                <Field label="Name">
                  <TextInput value={form.emergencyName} onChange={(e) => set('emergencyName', e.target.value)} style={edge('emergencyName')} />
                </Field>
                {errors.emergencyName && <FieldError>{errors.emergencyName}</FieldError>}
              </div>
              <div>
                <Field label="Phone">
                  <TextInput type="tel" inputMode="tel" value={form.emergencyPhone} onChange={(e) => set('emergencyPhone', e.target.value)} style={edge('emergencyPhone')} />
                </Field>
                {errors.emergencyPhone && <FieldError>{errors.emergencyPhone}</FieldError>}
              </div>
            </div>
            <div className="flex flex-wrap" style={{ gap: 8 }}>
              {RELATIONSHIPS.map((r) => (
                <Chip key={r} label={r} on={form.emergencyRelationship === r} onClick={() => set('emergencyRelationship', form.emergencyRelationship === r ? '' : r)} />
              ))}
            </div>
            {form.emergencyRelationship && !RELATIONSHIPS.includes(form.emergencyRelationship) && (
              <p style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>On file: {form.emergencyRelationship}</p>
            )}
          </div>
        </RecordSection>

        <RecordSection id="signin" number="05" title="Sign in">
          <dl className="pr-fields">
            <RecordRow label="Email" value={realEmail(email) ?? 'No email linked'}
              actions={[{ label: realEmail(email) ? 'Change email' : 'Link an email', to: '/member/change-email' }]} />
            <RecordRow label="Password" value="Needs your current password" actions={[{ label: 'Change password', to: '/member/change-password' }]} />
          </dl>
        </RecordSection>

        <RecordSection id="save" number="06" title="Save your changes">
          <p className="pr-section-note" role="status">
            {dirty ? `You changed ${changedCount} ${changedCount === 1 ? 'detail' : 'details'}.` : 'Nothing changed yet.'}
          </p>
          <div className="pr-confirm-actions">
            <NocButton variant="ghost" disabled={!dirty || saving} onClick={() => { setForm(saved); setErrors({}); }}>
              <ArrowCounterClockwise size={15} aria-hidden /> Undo
            </NocButton>
            <NocButton variant="fill" disabled={!dirty || saving} onClick={() => void save()}>
              {saving ? 'Saving…' : 'Save changes'}
            </NocButton>
          </div>
          <div className="pr-end">
            <p className="flex items-start" style={{ gap: 8 }}>
              <Lifebuoy size={14} className="flex-none" style={{ marginTop: 2 }} aria-hidden />
              Your check-in code and membership are set by the front desk and cannot be changed here.
            </p>
          </div>
        </RecordSection>
        </div>
      </article>
    </Page>
  );
}
