import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pencil, BarChart3, BookOpen, CheckCircle, Check, Ban, Trash2, Undo2 } from 'lucide-react';
import { Alert, Button, IconButton, Inset } from '@/components/ui';

const STEPS = [
  { phase: 'draft', icon: Pencil, labelKey: 'meets.phases.draft' },
  { phase: 'voting', icon: BarChart3, labelKey: 'meets.phases.voting' },
  { phase: 'reading', icon: BookOpen, labelKey: 'meets.phases.reading' },
  { phase: 'completed', icon: CheckCircle, labelKey: 'meets.phases.completed' },
] as const;

const confirmMessages: Record<string, string> = {
  draft: 'meetDetail.confirmBackToDraft',
  voting: 'meetDetail.confirmVoting',
  reading: 'meetDetail.confirmReading',
  completed: 'meetDetail.confirmComplete',
  cancelled: 'meetDetail.confirmCancel',
};

interface PhaseStepperProps {
  currentPhase: string;
  isHostOrAdmin: boolean;
  onPhaseChange: (phase: string) => Promise<void>;
  onDelete: () => Promise<void>;
  onCancel: (phase: 'cancelled') => Promise<void>;
  hasBookAndDate: boolean;
  canStartVoting: boolean;
  canBackToDraft: boolean;
  meetId: string;
}

type StepState = 'completed' | 'current' | 'next' | 'upcoming';

export function PhaseStepper({
  currentPhase,
  isHostOrAdmin,
  onPhaseChange,
  onDelete,
  onCancel,
  hasBookAndDate,
  canStartVoting,
  canBackToDraft,
}: PhaseStepperProps) {
  const { t } = useTranslation();
  const [pendingPhase, setPendingPhase] = useState<string | null>(null);
  const [changing, setChanging] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [error, setError] = useState('');

  const currentIndex = STEPS.findIndex(s => s.phase === currentPhase);

  // In draft with book+date selected, next step is reading (skip voting)
  const nextPhase = currentPhase === 'draft' && hasBookAndDate ? 'reading' : STEPS[currentIndex + 1]?.phase;

  const votingBlocked = nextPhase === 'voting' && !canStartVoting;

  function getStepState(stepIndex: number): StepState {
    if (stepIndex < currentIndex) return 'completed';
    if (stepIndex === currentIndex) return 'current';
    // When draft can skip to reading, voting (index 1) is not "next"
    if (nextPhase && STEPS[stepIndex]?.phase === nextPhase) return 'next';
    return 'upcoming';
  }

  const circleClasses: Record<StepState, string> = {
    completed: 'bg-tint text-primary',
    current: 'bg-primary text-on-primary',
    next: 'border border-edge text-muted',
    upcoming: 'border border-line text-edge',
  };

  const nextInteractive = 'hover:border-primary hover:text-primary cursor-pointer';

  const labelClasses: Record<StepState, string> = {
    completed: 'text-muted',
    current: 'text-primary font-bold',
    next: 'text-muted',
    upcoming: 'text-muted',
  };

  const handleStepClick = (stepIndex: number) => {
    const state = getStepState(stepIndex);
    if (state !== 'next' || !isHostOrAdmin) return;
    if (STEPS[stepIndex]!.phase === 'voting' && !canStartVoting) return;
    setPendingPhase(STEPS[stepIndex]!.phase);
  };

  const handleConfirm = async () => {
    if (!pendingPhase) return;
    setChanging(true);
    setError('');
    try {
      await onPhaseChange(pendingPhase);
      setPendingPhase(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed');
    } finally {
      setChanging(false);
    }
  };

  const handleCancel = async () => {
    setChanging(true);
    setError('');
    try {
      await onCancel('cancelled');
      setPendingPhase(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed');
    } finally {
      setChanging(false);
    }
  };

  const handleDelete = async () => {
    setError('');
    try {
      await onDelete();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed');
    }
  };

  return (
    <div className="mt-6">
      {/* Stepper */}
      <div className="flex items-center">
        {STEPS.map((step, i) => {
          const state = getStepState(i);
          const Icon = state === 'completed' ? Check : step.icon;
          const isClickable = state === 'next' && isHostOrAdmin && !(step.phase === 'voting' && votingBlocked);

          return (
            <div key={step.phase} className="flex items-center flex-1 last:flex-none">
              {/* Step circle + label */}
              <div className="flex flex-col items-center">
                <button
                  type="button"
                  onClick={() => handleStepClick(i)}
                  disabled={!isClickable}
                  className={`size-10 rounded-full flex items-center justify-center transition-colors ${circleClasses[state]} ${isClickable ? nextInteractive : ''} ${!isClickable ? 'cursor-default' : ''}`}
                  aria-current={state === 'current' ? 'step' : undefined}
                  title={isClickable ? t(step.labelKey) : undefined}
                >
                  <Icon />
                </button>
                <span className={`text-xs mt-1.5 whitespace-nowrap ${labelClasses[state]} ${state === 'current' ? 'block' : 'hidden sm:block'}`}>
                  {t(step.labelKey)}
                </span>
              </div>

              {/* Connector line */}
              {i < STEPS.length - 1 && (
                <div
                  className={`flex-1 mx-2 self-start mt-5 border-t ${
                    i < currentIndex
                      ? 'border-primary'
                      : i === currentIndex
                        ? 'border-dashed border-primary'
                        : 'border-dashed border-edge'
                  }`}
                />
              )}
            </div>
          );
        })}
      </div>

      {isHostOrAdmin && votingBlocked && (
        <p className="mt-3 text-sm text-muted">{t('meetDetail.votingNeedsOptions')}</p>
      )}

      {error && <Alert className="mt-3">{error}</Alert>}

      {/* Action buttons (cancel/delete) for host/admin */}
      {isHostOrAdmin && currentPhase !== 'completed' && (
        <div className="flex items-center gap-2 mt-4 justify-end">
          {canBackToDraft && (
            <Button
              onClick={() => setPendingPhase('draft')}
              className="mr-auto"
            >
              <Undo2 /> {t('meetDetail.backToDraft')}
            </Button>
          )}
          <IconButton
            onClick={() => setPendingPhase('cancelled')}
            label={t('meetDetail.cancelMeet')}
          >
            <Ban />
          </IconButton>
          <IconButton tone="danger"
            onClick={() => setShowDeleteConfirm(true)}
            label={t('meetDetail.deleteMeet')}
          >
            <Trash2 />
          </IconButton>
        </div>
      )}

      {/* Phase change confirmation */}
      {pendingPhase && pendingPhase !== 'cancelled' && (
        <Inset className="mt-3">
          <p className="text-sm text-ink mb-3">{t(confirmMessages[pendingPhase]!)}</p>
          <div className="flex gap-2">
            <Button variant="primary"
              onClick={handleConfirm}
              disabled={changing}
            >
              {t('meetDetail.confirm')}
            </Button>
            <Button variant="quiet"
              onClick={() => setPendingPhase(null)}
            >
              {t('common.cancel')}
            </Button>
          </div>
        </Inset>
      )}

      {/* Cancel confirmation */}
      {pendingPhase === 'cancelled' && (
        <Alert icon={false} className="mt-3 p-4">
          <p className="mb-3">{t('meetDetail.confirmCancel')}</p>
          <div className="flex gap-2">
            <Button variant="danger"
              onClick={handleCancel}
              disabled={changing}
            >
              {t('meetDetail.confirm')}
            </Button>
            <Button variant="quiet"
              onClick={() => setPendingPhase(null)}
            >
              {t('common.cancel')}
            </Button>
          </div>
        </Alert>
      )}

      {/* Delete confirmation */}
      {showDeleteConfirm && (
        <Alert icon={false} className="mt-3 p-4">
          <p className="mb-3">{t('meetDetail.confirmDelete')}</p>
          <div className="flex gap-2">
            <Button variant="danger"
              onClick={handleDelete}
            >
              {t('meetDetail.confirm')}
            </Button>
            <Button variant="quiet"
              onClick={() => setShowDeleteConfirm(false)}
            >
              {t('common.cancel')}
            </Button>
          </div>
        </Alert>
      )}
    </div>
  );
}
