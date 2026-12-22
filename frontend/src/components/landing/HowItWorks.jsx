import React from 'react';
import { GitBranch, FlaskConical, GitPullRequest } from 'lucide-react';

const STEPS = [
  {
    step: '01',
    title: 'Index Java Classes & Dependencies',
    icon: GitBranch,
    description:
      'Clones any public GitHub repository, parses Maven/Gradle manifests, and maps classes, methods, and internal dependency graphs.',
  },
  {
    step: '02',
    title: 'Hunt Bugs & Execute JUnit 5 Tests',
    icon: FlaskConical,
    description:
      'Detects concrete bugs, writes JUnit 5 regression tests, compiles and runs them on the JDK, and parses real stack traces.',
  },
  {
    step: '03',
    title: 'Verify Patches & Open Pull Requests',
    icon: GitPullRequest,
    description:
      'Applies surgical fixes, re-runs tests to confirm failures turn green, computes unified diffs, and creates GitHub Pull Requests.',
  },
];

export default function HowItWorks() {
  return (
    <section id="how-it-works-section" className="w-full scroll-mt-16">
      <div className="mb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-[#FEFDFE]/15 pb-3">
        <h2 className="type-section">How It Works</h2>
        <p className="type-ui text-[#B2C6FA]">
          Autonomous backend loop: inspect, test, diagnose, patch, verify, and ship.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {STEPS.map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.step} className="surface-card card-interactive p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-3.5">
                  <div className="w-9 h-9 surface-well flex items-center justify-center text-[#C7FC02]">
                    <Icon className="w-4 h-4" />
                  </div>
                  <span className="type-code text-[#C7FC02] font-semibold">{item.step}</span>
                </div>
                <h3 className="type-card-title mb-2">{item.title}</h3>
                <p className="type-body">{item.description}</p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
