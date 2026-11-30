export type PortalDepartment = {
  id: string;
  slug: string;
  name: string;
  intro: string;
  head: { name: string; role: string; biography: string; photoUrl?: string | null } | null;
  reference: { title: string; description: string } | null;
  facts: Array<{ id: string; iconKey: string; title: string; body: string }>;
  media: Array<{ id: string; title: string; description: string; kind: string; mimeType?: string; url?: string | null }>;
  scenario: {
    title: string;
    description: string;
    welcomeText?: string;
    emergencyTitle: string;
    emergencyBody: string;
    steps: Array<{
      id: string;
      title: string;
      description: string;
      sourceKey?: string;
      isAuxiliary?: boolean;
      isFeedback?: boolean;
      videoMediaId?: string | null;
      videoUrl?: string | null;
      actions: Array<{
        id: string;
        title: string;
        body: string;
        actionLabel: string;
        kind: string;
        targetStepId: string | null;
        targetMediaId: string | null;
      }>;
    }>;
  } | null;
};
