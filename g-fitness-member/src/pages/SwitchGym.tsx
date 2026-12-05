import { Navigate, useLocation } from 'react-router-dom';

/**
 * Switching gyms lives on the Gyms page since 2026-12-05 (components/gyms/GymSwitch.tsx). This address stays for old
 * links and notifications, and hands over the gym a member picked, if any.
 */
export default function SwitchGym() {
  const state = useLocation().state as { gym?: { id: string; name: string }; via?: string; ref?: string | null } | null;
  return <Navigate to="/choose-gym" replace state={state?.gym ? { switchTo: state } : null} />;
}
