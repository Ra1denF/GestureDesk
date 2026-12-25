import Camera from './pages/Camera';
import Dashboard from './pages/Dashboard';

export default function App() {
    return window.location.hash.includes('/camera') ? <Camera /> : <Dashboard />;
}
