import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { ApiError } from "./api/client";
import { registerServiceWorker } from "./features/notifications/push";
import { AuthProvider } from "./auth/AuthContext";
import { AccountPage } from "./features/auth/AccountPage";
import { AcceptInvitePage } from "./features/auth/AcceptInvitePage";
import { CompleteProfilePage } from "./features/auth/CompleteProfilePage";
import { ForcedChangePasswordPage } from "./features/auth/ForcedChangePasswordPage";
import { LoginPage } from "./features/auth/LoginPage";
import { AuditPage } from "./features/audit/AuditPage";
import { DashboardPage } from "./features/dashboard/DashboardPage";
import { DocumentsPage } from "./features/documents/DocumentsPage";
import { FinancePage } from "./features/finance/FinancePage";
import { MembershipPage } from "./features/finance/MembershipPage";
import { ApplicantPage } from "./features/hiring/ApplicantPage";
import { ApplyPage } from "./features/hiring/ApplyPage";
import { DrivePage } from "./features/hiring/DrivePage";
import { HiringPage } from "./features/hiring/HiringPage";
import { GroupPage } from "./features/hiring/GroupPage";
import { InterviewsPage } from "./features/hiring/InterviewsPage";
import { PlanRoundPage } from "./features/hiring/PlanRoundPage";
import { HomePage } from "./features/home/HomePage";
import { RecruitmentPage } from "./features/members/RecruitmentPage";
import { PersonScoresPage } from "./features/scores/PersonScoresPage";
import { TrackerDetailPage } from "./features/tracker/TrackerDetailPage";
import { TrackerPage } from "./features/tracker/TrackerPage";
import { ScoresPage } from "./features/scores/ScoresPage";
import { EventDetailPage } from "./features/events/EventDetailPage";
import { EventsPage } from "./features/events/EventsPage";
import { DepartmentDetailPage } from "./features/org/DepartmentDetailPage";
import { OrgPage } from "./features/org/OrgPage";
import { PositionDetailPage } from "./features/org/PositionDetailPage";
import { TeamListPage } from "./features/org/TeamListPage";
import { RolesPage } from "./features/roles/RolesPage";
import { TaskDetailPage } from "./features/tasks/TaskDetailPage";
import { TasksPage } from "./features/tasks/TasksPage";
import { UserDetailPage } from "./features/users/UserDetailPage";
import { UsersPage } from "./features/users/UsersPage";
import "./index.css";
import { AppLayout } from "./layouts/AppLayout";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 2,
      refetchOnWindowFocus: false,
    },
  },
});

// A 401 anywhere means the session ended (logout elsewhere, expiry, suspension): refresh `me`.
queryClient.getQueryCache().subscribe((event) => {
  const error = event.type === "updated" ? event.query.state.error : null;
  if (error instanceof ApiError && error.status === 401 && event.query.queryKey[0] !== "me") {
    queryClient.setQueryData(["me"], null);
  }
});

registerServiceWorker();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/apply/:slug" element={<ApplyPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/change-password" element={<ForcedChangePasswordPage />} />
            <Route path="/complete-profile" element={<CompleteProfilePage />} />
            <Route path="/accept-invite" element={<AcceptInvitePage />} />
            <Route path="/app" element={<AppLayout />}>
              <Route index element={<DashboardPage />} />
              <Route path="events" element={<EventsPage />} />
              <Route path="events/:id" element={<EventDetailPage />} />
              <Route path="tasks" element={<TasksPage />} />
              <Route path="tasks/:id" element={<TaskDetailPage />} />
              <Route path="documents" element={<DocumentsPage />} />
              <Route path="tracker" element={<TrackerPage />} />
              <Route path="tracker/:id" element={<TrackerDetailPage />} />
              <Route path="finance" element={<FinancePage />} />
              <Route path="membership" element={<MembershipPage />} />
              <Route path="recruitment" element={<RecruitmentPage />} />
              <Route path="hiring" element={<HiringPage />} />
              <Route path="hiring/interviews" element={<InterviewsPage />} />
              <Route path="hiring/groups/plan" element={<PlanRoundPage />} />
              <Route path="hiring/groups/:key" element={<GroupPage />} />
              <Route path="hiring/groups/:key/plan" element={<PlanRoundPage />} />
              <Route path="hiring/:id" element={<DrivePage />} />
              <Route path="hiring/applicants/:id" element={<ApplicantPage />} />
              <Route path="hiring/applicants/:id/plan" element={<PlanRoundPage />} />
              <Route path="scores" element={<ScoresPage />} />
              <Route path="scores/people/:id" element={<PersonScoresPage />} />
              <Route path="users" element={<UsersPage />} />
              <Route path="users/:id" element={<UserDetailPage />} />
              <Route path="team" element={<TeamListPage />} />
              <Route path="org" element={<OrgPage />} />
              <Route path="org/departments/:id" element={<DepartmentDetailPage />} />
              <Route path="org/positions/:id" element={<PositionDetailPage />} />
              <Route path="roles" element={<RolesPage />} />
              <Route path="audit" element={<AuditPage />} />
              <Route path="account" element={<AccountPage />} />
            </Route>
            <Route path="*" element={<Navigate to="/app" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);
