// src/contexts/AuthContext.jsx
import React, { createContext, useContext, useState, useEffect } from "react";
import { supabase } from "../supabaseClient";

const AuthContext = createContext();

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within an AuthProvider");
  return context;
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // Keep user in sync with session
  useEffect(() => {
    const getSession = async () => {
      const { data } = await supabase.auth.getSession();
      setUser(data.session?.user || null);
      setLoading(false);
    };

    getSession();

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user || null);
    });

    return () => subscription?.subscription?.unsubscribe();
  }, []);

  // Ensure profile exists in Profiles table
  const ensureProfile = async (user, fullname, operator_id) => {
    if (!user) return;
    try {
      const { error } = await supabase
        .from("Profiles")
        .upsert(
          {
            id: user.id,
            fullname: fullname || user.user_metadata?.fullname || "",
            operator_id: operator_id || user.user_metadata?.operator_id || "",
            email: user.email,
          },
          { onConflict: "id" }
        );
      if (error) console.error("Profile upsert failed:", error.message);
    } catch (err) {
      console.error("Profile upsert exception:", err);
    }
  };

  // Sign Up
const signUp = async ({ fullname, operator_id, email, passcode }) => {
    try {
      // Validate passcode length
      if (passcode.length < 8 || passcode.length > 32) {
        return { success: false, error: "Passcode must be between 8 and 32 characters long." };
      }
  
      // Check if operator_id already exists
      const { data: existingOperator, error: operatorError } = await supabase
        .from("Profiles")
        .select("operator_id")
        .eq("operator_id", operator_id)
        .maybeSingle();
  
      if (operatorError) {
        console.error("Operator ID check error:", operatorError.message);
        return { success: false, error: "Something went wrong. Please try again." };
      }
  
      if (existingOperator) {
        return { success: false, error: "This operator ID is already taken." };
      }
  
      // Check if email already exists in Profiles table
      const { data: existingEmail, error: emailError } = await supabase
        .from("Profiles")
        .select("email")
        .eq("email", email)
        .maybeSingle();
  
      if (emailError) {
        console.error("Email check error:", emailError.message);
        return { success: false, error: "Something went wrong. Please try again." };
      }
  
      if (existingEmail) {
        return { success: false, error: "This email is already registered." };
      }
  
      // Sign up with email/passcode
      const { data, error: authError } = await supabase.auth.signUp({
        email,
        password: passcode,
        options: { data: { fullname, operator_id } }, // store metadata
      });
  
      if (authError) {
        console.error("Auth error:", authError.message);
        if (authError.message.toLowerCase().includes("password")) {
          return { success: false, error: "Passcode is too weak." };
        }
        return { success: false, error: "Unable to create account. Please try again." };
      }
  
      // If email confirmation is required, session may be null
      if (!data.session) {
        return {
          success: true,
          pendingEmailConfirmation: true,
          message: "Check your inbox to confirm your email before logging in.",
        };
      }
  
      // Upsert profile immediately
      await ensureProfile(data.user, fullname, operator_id);
  
      setUser(data.user);
      return { success: true };
    } catch (err) {
      console.error("Signup exception:", err);
      return { success: false, error: "Something went wrong. Please try again." };
    }
  };  

  // Sign In
  const signIn = async (email, passcode) => {
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password: passcode });

      if (error) {
        console.error("SignIn error:", error.message);
        if (error.message.toLowerCase().includes("invalid"))
          return { success: false, error: "Invalid email or passcode." };
        return { success: false, error: "Unable to sign in. Please try again." };
      }

      if (data.user) {
        setUser(data.user);
        await ensureProfile(data.user); // ensure profile exists
        return { success: true };
      }

      return { success: false, error: "Unable to sign in." };
    } catch (err) {
      console.error("SignIn exception:", err);
      return { success: false, error: "Something went wrong. Please try again." };
    }
  };

  // Sign Out
  const signOut = async () => {
    await supabase.auth.signOut();
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, signUp, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  );
};

