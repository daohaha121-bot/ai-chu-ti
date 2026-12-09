import { createApp } from 'vue';
import { createPinia } from 'pinia';

import App from './App.vue';
import { createAppRouter } from './router';
import './style.css';

const app = createApp(App);
app.use(createPinia());

const router = createAppRouter(app);
app.use(router);

router.isReady().then(() => {
  app.mount('#app');
});
