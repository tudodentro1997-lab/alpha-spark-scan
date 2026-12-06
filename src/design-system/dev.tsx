import { createRoot } from 'react-dom/client';
import DesignGallery from './DesignGallery';
import '../index.css';

const root = document.getElementById('root');
if (root) createRoot(root).render(<DesignGallery />);
