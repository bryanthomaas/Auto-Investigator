import React from 'react';
import { Network, Bug, FlaskConical, Wrench, GitPullRequest, Terminal } from 'lucide-react';

const FEATURES = [
  {
    icon: Network,
    title: 'Java Class & Dependency Graph',
    description: 'Parses pom.xml, Gradle builds, packages, methods, and cross-class edges into interactive Mermaid graphs.',
  },
  {
    icon: Bug,
    title: 'Grounded Bug Detection',
    description: 'Finds real NullPointerExceptions, off-by-one boundaries, integer division bugs, and String == issues.',
  },
  {
    icon: FlaskConical,
    title: 'JUnit 5 Generation & Execution',
    description: 'Writes compilable JUnit 5 tests and executes them on a real JDK via Maven, Gradle, or javac + JUnit 5.',
  },
  {
    icon: Terminal,
    title: 'Real Failure Analysis',
    description: 'Parses Surefire/JUnit XML reports and stack traces to diagnose root causes with exact line numbers.',
  },
  {
    icon: Wrench,
    title: 'Test-Verified Code Patches',
    description: 'Applies minimal patches in a sandboxed clone and re-runs the test suite to prove failing tests pass.',
  },
  {
    icon: GitPullRequest,
    title: 'GitHub Pull Request Creation',
    description: 'Creates branches (auto-forking when needed), commits verified fixes and tests, and opens PRs via GitHub API.',
  },
];

export default function FeatureGrid() {
  return (
    <section className="w-full">
      <div className="mb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-[#FEFDFE]/15 pb-3">
        <h2 className="type-section">Capabilities</h2>
        <p className="type-ui text-[#B2C6FA]">
          Backend engineering, tool-calling agent orchestration, real JVM testing, and GitHub automation.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {FEATURES.map((feature, idx) => {
          const Icon = feature.icon;
          return (
            <div key={idx} className="surface-card card-interactive p-5 flex flex-col justify-between">
              <div>
                <div className="w-9 h-9 surface-well flex items-center justify-center text-[#C7FC02] mb-3.5">
                  <Icon className="w-4 h-4" />
                </div>
                <h3 className="type-card-title mb-2">{feature.title}</h3>
                <p className="type-body">{feature.description}</p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
