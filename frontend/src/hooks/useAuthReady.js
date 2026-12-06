import { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/firebase/config';

/**
 * Firebase Auth oturum durumunun kesinleşmesini bekleyen ortak hook.
 * auth.onAuthStateChanged ilk yanıtını verene kadar authReady=false döner.
 * Oturum kaynağı olarak yalnızca Firebase kullanıcısı esas alınır (localStorage/medterm_user kullanılmaz).
 */
export const useAuthReady = () => {
  const [state, setState] = useState({
    authReady: false,
    firebaseUser: null,
    uid: null,
  });

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      const validUser = user && !user.isAnonymous ? user : null;
      setState({
        authReady: true,
        firebaseUser: validUser,
        uid: validUser?.uid || null,
      });
    });

    return () => unsubscribe();
  }, []);

  return state;
};

export default useAuthReady;
