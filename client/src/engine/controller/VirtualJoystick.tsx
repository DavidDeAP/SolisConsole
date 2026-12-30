import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

interface VirtualJoystickProps {
  variant: 'move' | 'aim';
  accentColor: string;
  label: string;
  onChange: (vec: { x: number; y: number; active: boolean; power: number }) => void;
  onRelease?: (info: { angle: number; power: number; quickTap: boolean }) => void;
}

const MAX_RADIUS = 56;
const DEADZONE = 0.16;

/**
 * Joystick analógico multitouch independiente por `pointerId`.
 * Permite usar el pulgar izquierdo (mover) y derecho (apuntar/disparar) + botones a la vez.
 */
export function VirtualJoystick({
  variant,
  accentColor,
  label,
  onChange,
  onRelease,
}: VirtualJoystickProps) {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const knobRef = useRef<HTMLDivElement | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const startTimeRef = useRef(0);
  const maxPowerRef = useRef(0);
  const lastAngleRef = useRef(0);
  const lastVecRef = useRef({ x: 0, y: 0, power: 0 });
  const [engaged, setEngaged] = useState(false);

  const resetKnob = () => {
    if (knobRef.current) {
      knobRef.current.style.transform = 'translate3d(0px, 0px, 0)';
    }
  };

  const updatePointer = (clientX: number, clientY: number) => {
    const base = baseRef.current;
    if (!base) return;
    const rect = base.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(MAX_RADIUS, dist);
    const angle = Math.atan2(dy, dx);
    if (dist > 0) {
      dx = Math.cos(angle) * clamped;
      dy = Math.sin(angle) * clamped;
    }

    const power = clamped / MAX_RADIUS;
    if (power > maxPowerRef.current) maxPowerRef.current = power;

    if (knobRef.current) {
      knobRef.current.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
    }

    if (power < DEADZONE) {
      lastVecRef.current = { x: 0, y: 0, power: 0 };
      onChange({ x: 0, y: 0, active: false, power: 0 });
      return;
    }

    const normX = Math.cos(angle) * ((power - DEADZONE) / (1 - DEADZONE));
    const normY = Math.sin(angle) * ((power - DEADZONE) / (1 - DEADZONE));
    lastAngleRef.current = angle;
    lastVecRef.current = { x: normX, y: normY, power };
    onChange({ x: normX, y: normY, active: true, power });
  };

  const handleDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== null) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    activePointerIdRef.current = e.pointerId;
    startTimeRef.current = performance.now();
    maxPowerRef.current = 0;
    setEngaged(true);
    updatePointer(e.clientX, e.clientY);
  };

  const handleMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    updatePointer(e.clientX, e.clientY);
  };

  const handleUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    const durationMs = performance.now() - startTimeRef.current;
    const quickTap = durationMs < 190 && maxPowerRef.current < 0.34;
    const releaseAngle = lastAngleRef.current;
    const releasePower = Math.max(0.35, lastVecRef.current.power);

    activePointerIdRef.current = null;
    setEngaged(false);
    resetKnob();
    onChange({ x: 0, y: 0, active: false, power: 0 });

    if (onRelease) {
      if (quickTap || maxPowerRef.current >= DEADZONE) {
        onRelease({ angle: releaseAngle, power: releasePower, quickTap });
      }
    }
  };

  return (
    <div
      className={`joystick-zone joystick-zone--${variant} ${engaged ? 'joystick-zone--active' : ''}`}
      onPointerDown={handleDown}
      onPointerMove={handleMove}
      onPointerUp={handleUp}
      onPointerCancel={handleUp}
      role="application"
      aria-label={label}
    >
      <div
        ref={baseRef}
        className="joystick-base"
        style={engaged ? { borderColor: accentColor } : undefined}
      >
        <div className="joystick-cross" aria-hidden="true" />
        <div
          ref={knobRef}
          className="joystick-knob"
          style={{
            backgroundColor: variant === 'aim' ? '#FF4D3D' : accentColor,
          }}
        />
      </div>
      <span className="joystick-label">{label}</span>
    </div>
  );
}
