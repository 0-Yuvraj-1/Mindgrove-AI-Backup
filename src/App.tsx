import React from 'react';
import { Loader2 } from 'lucide-react';
import { ConfirmModal } from './components/ConfirmModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { QuickCaptureModal } from './components/QuickCaptureModal';
import { SourceViewerModal } from './components/SourceViewerModal';
import { WorkspaceShell } from './components/WorkspaceShell';
import { MindgroveProvider, useMindgrove } from './context/MindgroveContext';
import { AIMemoryView } from './views/AIMemoryView';
import { DecisionAssistantView } from './views/DecisionAssistantView';
import { IntegrationsView } from './views/IntegrationsView';
import { KnowledgeExplorationView } from './views/KnowledgeExplorationView';
import { KnowledgeTreeView } from './views/KnowledgeTreeView';
import { NotificationsView } from './views/NotificationsView';
import { SettingsView } from './views/SettingsView';
import { SmartDeadlinesView } from './views/SmartDeadlinesView';
import { TasksDeadlinesView } from './views/TasksDeadlinesView';
import { WelcomeView } from './views/WelcomeView';

const ActiveWorkspace: React.FC = () => {
  const { user, authLoading, route } = useMindgrove();

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#090611] text-[#C4B8D8]">
        <div className="flex items-center gap-3 text-sm">
          <Loader2 className="h-5 w-5 animate-spin text-[#45DDF5]" />
          <span>Waking Mindgrove knowledge network...</span>
        </div>
      </div>
    );
  }

  if (!user || route === 'welcome') {
    return <WelcomeView />;
  }

  const renderRoute = () => {
    switch (route) {
      case 'ai-memory':
        return <AIMemoryView />;
      case 'smart-deadlines':
        return <SmartDeadlinesView />;
      case 'task-manager':
        return <TasksDeadlinesView />;
      case 'decisions':
        return <DecisionAssistantView />;
      case 'explore':
        return <KnowledgeExplorationView />;
      case 'notifications':
        return <NotificationsView />;
      case 'connections':
        return <IntegrationsView />;
      case 'settings':
        return <SettingsView />;
      case 'knowledge-tree':
      default:
        return <KnowledgeTreeView />;
    }
  };

  return (
    <>
      <WorkspaceShell>{renderRoute()}</WorkspaceShell>
      <QuickCaptureModal />
      <SourceViewerModal />
      <ConfirmModal />
    </>
  );
};

export const App: React.FC = () => {
  return (
    <ErrorBoundary>
      <MindgroveProvider>
        <ActiveWorkspace />
      </MindgroveProvider>
    </ErrorBoundary>
  );
};

export default App;
