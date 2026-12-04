import { Route, Routes, useParams } from 'react-router';
import { client } from './api';
import { App } from './App';
import { SharedPage } from './components/SharedPage';

/** The public page reads as nobody: no user, so no `Authorization` header. */
const publicApi = client(null);

/** `useParams` decodes the token; the client encodes it again on its way to the API. */
function SharedRoute() {
  const { token } = useParams();
  return <SharedPage key={token} api={publicApi} token={token ?? null} />;
}

/**
 * The app's routes: a share link opens the public page without sign-in, a `/shared/` path without a
 * single token is a dead link, and everything else is the app (its state stays out of the URL).
 */
export function Root() {
  return (
    <Routes>
      <Route path="/shared/:token" element={<SharedRoute />} />
      <Route path="/shared/*" element={<SharedPage api={publicApi} token={null} />} />
      <Route path="*" element={<App />} />
    </Routes>
  );
}
