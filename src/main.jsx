import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, MemoryRouter } from 'react-router-dom';
import App from './App';
import './styles.css';
// The hosted prototype lives inside a page that cannot use URL paths, so that build (VITE_PREVIEW_ROUTER=memory) keeps its routes in memory.
const Router = import.meta.env.VITE_PREVIEW_ROUTER === 'memory' ? MemoryRouter : BrowserRouter;
createRoot(document.getElementById('root')).render(<StrictMode><Router><App /></Router></StrictMode>);
