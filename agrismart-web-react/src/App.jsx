import { Routes, Route, Navigate } from 'react-router-dom';
import useAuthStore from './stores/authStore';
import Layout from './components/Layout';
import LandingPage from './pages/LandingPage';
import PricingPage from './pages/PricingPage';
import Login from './pages/Login';
import Register from './pages/Register';
import Dashboard from './pages/Dashboard';
import Irrigation from './pages/Irrigation';
import CropPlanning from './pages/CropPlanning';
import Climate from './pages/Climate';
import DroneMonitoring from './pages/DroneMonitoring';
import Resources from './pages/Resources';
import DiseaseDetection from './pages/DiseaseDetection';
import ChatAssistant from './pages/ChatAssistant';
import Alerts from './pages/Alerts';
import HardwareSimulation from './pages/HardwareSimulation';

function ProtectedRoute({ children }) {
  const { token } = useAuthStore();
  if (!token) return <Navigate to="/landing" replace />;
  return children;
}

function PublicRoute({ children }) {
  const { token } = useAuthStore();
  if (token) return <Navigate to="/" replace />;
  return children;
}

function App() {
  return (
    <Routes>
      <Route path="/landing" element={<PublicRoute><LandingPage /></PublicRoute>} />
      <Route path="/pricing" element={<PublicRoute><PricingPage /></PublicRoute>} />
      <Route path="/login" element={<PublicRoute><Login /></PublicRoute>} />
      <Route path="/register" element={<PublicRoute><Register /></PublicRoute>} />
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <Layout />
          </ProtectedRoute>
        }
      >
        <Route index element={<Dashboard />} />
        <Route path="irrigation" element={<Irrigation />} />
        <Route path="crops" element={<CropPlanning />} />
        <Route path="climate" element={<Climate />} />
        <Route path="drones" element={<DroneMonitoring />} />
        <Route path="resources" element={<Resources />} />
        <Route path="diseases" element={<DiseaseDetection />} />
        <Route path="assistant" element={<ChatAssistant />} />
        <Route path="alerts" element={<Alerts />} />
        <Route path="hardware" element={<HardwareSimulation />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default App;
