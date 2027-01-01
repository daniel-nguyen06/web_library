import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import type { Role } from './domain/types';
import { AppProvider, homeOf, useApp } from './state/app';
import { ReaderProvider } from './state/reader';
import { ToastProvider } from './ui/kit';
import { Layout } from './ui/Layout';
import { AccountList } from './pages/Accounts';
import { BookDetail, BookForm, BookList } from './pages/Books';
import { CardDetail, CardList } from './pages/Cards';
import { BorrowPage, ReturnPage } from './pages/Circulation';
import { Dashboard } from './pages/Dashboard';
import { FinancePage } from './pages/Finance';
import { IssueCard } from './pages/IssueCard';
import { LoanDetail, LoanList } from './pages/Loans';
import { Login } from './pages/Login';
import { MyCard, MyHome, MyLoans, MyPin, MyWalletPage } from './pages/Me';
import { ReaderPage } from './pages/Reader';
import { ReconciliationPage } from './pages/Reconciliation';
import { StudentAccount, StudentDetail, StudentForm, StudentList } from './pages/Students';
import { TransactionDetail, TransactionList } from './pages/Transactions';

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
                <Route index element={<Dashboard />} />
                <Route path="borrow" element={<BorrowPage />} />
                <Route path="return" element={<ReturnPage />} />
                <Route path="finance" element={<FinancePage />} />
                <Route path="reconciliation" element={<ReconciliationPage />} />
                <Route path="books" element={<BookList admin />} />
                <Route path="books/new" element={<BookForm />} />
                <Route path="books/:id" element={<BookDetail admin />} />
                <Route path="books/:id/edit" element={<BookForm />} />
                <Route path="loans" element={<LoanList />} />
                <Route path="loans/:id" element={<LoanDetail />} />
                <Route path="transactions" element={<TransactionList />} />
                <Route path="transactions/:id" element={<TransactionDetail />} />
                <Route path="accounts" element={<AccountList />} />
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
                <Route index element={<MyHome />} />
                <Route path="card" element={<MyCard />} />
                <Route path="card/pin" element={<MyPin />} />
                <Route path="books" element={<BookList />} />
                <Route path="books/:id" element={<BookDetail />} />
                <Route path="loans" element={<MyLoans />} />
                <Route path="wallet" element={<MyWalletPage />} />
              </Route>
              <Route path="*" element={<Home />} />
            </Routes>
          </HashRouter>
        </ReaderProvider>
      </ToastProvider>
    </AppProvider>
  );
}
