import { render, type ComponentType } from 'preact';
import { LocationProvider, Route, Router, useLocation } from 'preact-iso';
import { useEffect } from 'preact/hooks';
import { Layout } from './components/Layout';
import { AuthProvider, useAuth } from './lib/auth';
import { Login } from './pages/Login';
import { MyMissions } from './pages/MyMissions';
import { Missions } from './pages/admin/Missions';
import { Review } from './pages/admin/Review';
import { Storage } from './pages/admin/Storage';
import { Templates } from './pages/admin/Templates';
import { Users } from './pages/admin/Users';
import './styles.css';

function Guard({ page: Page, admin }: { page: ComponentType; admin?: boolean }) {
  const { user, ready } = useAuth();
  const { route } = useLocation();
  const allowed = user && (!admin || user.role === 'admin');

  useEffect(() => {
    if (ready && !user) route('/login', true);
    else if (ready && !allowed) route('/', true);
  }, [ready, user, allowed]);

  if (!allowed) return null;
  return (
    <Layout>
      <Page />
    </Layout>
  );
}

const page = (component: ComponentType, admin = false) => () => <Guard page={component} admin={admin} />;

// Created once at module level so routes don't remount on every render.
const Home = page(MyMissions);
const AdminReview = page(Review, true);
const AdminMissions = page(Missions, true);
const AdminTemplates = page(Templates, true);
const AdminUsers = page(Users, true);
const AdminStorage = page(Storage, true);

function App() {
  const { ready } = useAuth();
  if (!ready) return null;
  return (
    <Router>
      <Route path="/login" component={Login} />
      <Route path="/" component={Home} />
      <Route path="/admin/review" component={AdminReview} />
      <Route path="/admin/missions" component={AdminMissions} />
      <Route path="/admin/templates" component={AdminTemplates} />
      <Route path="/admin/users" component={AdminUsers} />
      <Route path="/admin/storage" component={AdminStorage} />
      <Route default component={Home} />
    </Router>
  );
}

render(
  <LocationProvider>
    <AuthProvider>
      <App />
    </AuthProvider>
  </LocationProvider>,
  document.getElementById('app')!,
);
