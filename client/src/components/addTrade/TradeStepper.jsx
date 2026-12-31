import React from 'react';
import { Check } from 'lucide-react';

const STEPS = [
  { id: 1, title: 'Trade Details', shortTitle: 'Details' },
  { id: 2, title: 'Execution', shortTitle: 'Execution' },
  { id: 3, title: 'Review & Notes', shortTitle: 'Review' }
];

export const TradeStepper = ({ currentStep, maxReachableStep = 3, onSelectStep }) => {
  return (
    <nav className="at-stepper" aria-label="Trade Entry Progress">
      <ol className="at-stepper-list">
        {STEPS.map((step, idx) => {
          const isActive = currentStep === step.id;
          const isCompleted = currentStep > step.id;
          const isClickable = step.id <= maxReachableStep || isCompleted || isActive;

          return (
            <React.Fragment key={step.id}>
              <li
                className={`at-step-item ${isActive ? 'is-active' : ''} ${isCompleted ? 'is-completed' : ''}`}
              >
                <button
                  type="button"
                  className="at-step-btn"
                  onClick={() => isClickable && onSelectStep(step.id)}
                  aria-current={isActive ? 'step' : undefined}
                >
                  <span className="at-step-circle" aria-hidden="true">
                    {isCompleted ? <Check size={14} strokeWidth={2.75} /> : step.id}
                  </span>
                  <span className="at-step-label">
                    <span className="at-step-label-full">{step.title}</span>
                    <span className="at-step-label-short">{step.shortTitle}</span>
                  </span>
                </button>
              </li>

              {idx < STEPS.length - 1 && (
                <li
                  className={`at-step-connector ${currentStep > step.id ? 'is-filled' : ''}`}
                  aria-hidden="true"
                />
              )}
            </React.Fragment>
          );
        })}
      </ol>
    </nav>
  );
};
