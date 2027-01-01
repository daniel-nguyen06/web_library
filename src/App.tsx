import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import type { Role } from './domain/types';
import { AppProvider, homeOf, useApp } from './state/app';
import { ReaderProvider } from './state/reader';
import { ToastProvider } from './ui/kit';
import { Layout } from './ui/Layout';
import { CardDetail, CardList } from './pages/Cards';
import { IssueCard } from './pages/IssueCard';
import { Login } from './pages/Login';
import { ReaderPage } from './pages/Reader';
import { StudentAccount, StudentDetail, StudentForm, StudentList } from './pages/Students';

/** Chỉ cho đúng vai trò vào; sai vai trò thì về trang chủ của mình. */
function Guard({ role }: { role: Role }) {
  const { user } = useApp();
  if (!user) return <Navigate to="/login" replace />;
  return user.role === role ? <Layout /> : <Navigate to={homeOf(user.role)} replace />;
}
function Home() {
  const { user } = useApp();
  return <Navigate to={user ? homeOf(user.role) : '/login'} replace />;
}

export default function App() {
  return (
    <AppProvider>
      <ToastProvider>
        <ReaderProvider>
          <HashRouter>
            <Routes>
              <Route path="/login" element={<Login />} />
              <Route element={<Guard role="ADMIN" />}>
                <Route index element={<Navigate to="/reader" replace />} />
                <Route path="reader" element={<ReaderPage />} />
                <Route path="students" element={<StudentList />} />
                <Route path="students/new" element={<StudentForm />} />
                <Route path="students/:id" element={<StudentDetail />} />
                <Route path="students/:id/edit" element={<StudentForm />} />
                <Route path="students/:id/account" element={<StudentAccount />} />
                <Route path="students/:id/issue" element={<IssueCard />} />
                <Route path="cards" element={<CardList />} />
                <Route path="cards/:id" element={<CardDetail />} />
              </Route>
              <Route path="me" element={<Guard role="STUDENT" />}>
                <Route index element={<p>Cổng sinh viên</p>} />
              </Route>
              <Route path="*" element={<Home />} />
            </Routes>
          </HashRouter>
        </ReaderProvider>
      </ToastProvider>
    </AppProvider>
  );
}
