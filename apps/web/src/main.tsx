import { render, type ComponentType } from 'preact';
import { LocationProvider, Route, Router, useLocation } from 'preact-iso';
import { useEffect } from 'preact/hooks';
import { Layout } from './components/Layout';
import { AuthProvider, useAuth } from './lib/auth';
import { Badges } from './pages/Badges';
import { Login } from './pages/Login';
import { MyMissions } from './pages/MyMissions';
import { Points } from './pages/Points';
import { Badges as AdminBadgesPage } from './pages/admin/Badges';
import { Cashouts } from './pages/admin/Cashouts';
import { Missions } from './pages/admin/Missions';
import { Redemptions } from './pages/admin/Redemptions';
import { Review } from './pages/admin/Review';
import { Settings } from './pages/admin/Settings';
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
const MyPoints = page(Points);
const MyBadges = page(Badges);
const AdminReview = page(Review, true);
const AdminMissions = page(Missions, true);
const AdminTemplates = page(Templates, true);
const AdminUsers = page(Users, true);
const AdminStorage = page(Storage, true);
const AdminCashouts = page(Cashouts, true);
const AdminBadges = page(AdminBadgesPage, true);
const AdminRedemptions = page(Redemptions, true);
const AdminSettings = page(Settings, true);

function App() {
  const { ready } = useAuth();
  if (!ready) return null;
  return (
    <Router>
      <Route path="/login" component={Login} />
      <Route path="/" component={Home} />
      <Route path="/points" component={MyPoints} />
      <Route path="/badges" component={MyBadges} />
      <Route path="/admin/review" component={AdminReview} />
      <Route path="/admin/missions" component={AdminMissions} />
      <Route path="/admin/templates" component={AdminTemplates} />
      <Route path="/admin/users" component={AdminUsers} />
      <Route path="/admin/storage" component={AdminStorage} />
      <Route path="/admin/cashouts" component={AdminCashouts} />
      <Route path="/admin/badges" component={AdminBadges} />
      <Route path="/admin/redemptions" component={AdminRedemptions} />
      <Route path="/admin/settings" component={AdminSettings} />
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
