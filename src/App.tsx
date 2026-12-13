import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppProvider, useApp } from './state/app';
import { ReaderProvider } from './state/reader';
import { ToastProvider } from './ui/kit';
import { Layout } from './ui/Layout';
import { BookDetail, BookForm, BookList } from './pages/Books';
import { CardDetail, CardList, IssueDemoCard } from './pages/Cards';
import { BorrowPage, ReturnPage } from './pages/Circulation';
import { Dashboard } from './pages/Dashboard';
import { FinancePage, WalletPage } from './pages/Finance';
import { IssueRealCard } from './pages/IssueRealCard';
import { LoanDetail, LoanList } from './pages/Loans';
import { Login } from './pages/Login';
import { Notifications } from './pages/Notifications';
import { ReaderPage } from './pages/Reader';
import { ReconDetail, ReconList } from './pages/Reconciliation';
import { SettingsPage } from './pages/Settings';
import { StudentAccount, StudentDetail, StudentForm, StudentList } from './pages/Students';
import { TransactionDetail, TransactionList } from './pages/Transactions';

function Guard() {
  const { user } = useApp();
  return user ? <Layout /> : <Navigate to="/login" replace />;
}

export default function App() {
  return (
    <AppProvider>
      <ToastProvider>
        <ReaderProvider>
          <HashRouter>
            <Routes>
              <Route path="/login" element={<Login />} />
              <Route element={<Guard />}>
                <Route index element={<Dashboard />} />
                <Route path="reader" element={<ReaderPage />} />
                <Route path="borrow" element={<BorrowPage />} />
                <Route path="return" element={<ReturnPage />} />
                <Route path="finance" element={<FinancePage />} />
                <Route path="students" element={<StudentList />} />
                <Route path="students/new" element={<StudentForm />} />
                <Route path="students/:id" element={<StudentDetail />} />
                <Route path="students/:id/edit" element={<StudentForm />} />
                <Route path="students/:id/account" element={<StudentAccount />} />
                <Route path="students/:id/issue" element={<IssueRealCard />} />
                <Route path="cards" element={<CardList />} />
                <Route path="cards/issue" element={<IssueDemoCard />} />
                <Route path="cards/:id" element={<CardDetail />} />
                <Route path="books" element={<BookList />} />
                <Route path="books/new" element={<BookForm />} />
                <Route path="books/:id" element={<BookDetail />} />
                <Route path="books/:id/edit" element={<BookForm />} />
                <Route path="loans" element={<LoanList />} />
                <Route path="loans/:id" element={<LoanDetail />} />
                <Route path="wallet" element={<WalletPage />} />
                <Route path="transactions" element={<TransactionList />} />
                <Route path="transactions/:id" element={<TransactionDetail />} />
                <Route path="reconciliation" element={<ReconList />} />
                <Route path="reconciliation/:id" element={<ReconDetail />} />
                <Route path="notifications" element={<Notifications />} />
                <Route path="settings" element={<SettingsPage />} />
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </HashRouter>
        </ReaderProvider>
      </ToastProvider>
    </AppProvider>
  );
}
