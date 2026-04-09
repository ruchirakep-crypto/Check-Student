/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import { 
  CheckCircle2, 
  Clock, 
  MapPin, 
  User, 
  Calendar, 
  Bell, 
  Menu,
  ChevronRight,
  QrCode,
  LogIn,
  GraduationCap,
  Plus,
  Settings,
  BookOpen,
  Users,
  ArrowLeft,
  Camera,
  UserCheck,
  UserX,
  Play,
  RefreshCw,
  LogOut,
  X,
  BarChart3
} from "lucide-react";
import CourseCard from "@/src/components/CourseCard";
import StudentRow from "@/src/components/StudentRow";
import { auth, db, subscribeToData, OperationType, handleFirestoreError } from "@/src/lib/firebase";
import { submitAttendance } from "@/src/services/attendanceService";
import { 
  signInWithPopup, 
  GoogleAuthProvider, 
  onAuthStateChanged, 
  signOut,
  User as FirebaseUser
} from "firebase/auth";
import { 
  doc, 
  setDoc, 
  getDoc, 
  collection, 
  query, 
  where, 
  orderBy,
  addDoc,
  serverTimestamp,
  increment,
  updateDoc
} from "firebase/firestore";

type Role = "student" | "teacher";
type View = "login" | "dashboard" | "course-detail" | "student-check-in";

export default function App() {
  const [view, setView] = useState<View>("login");
  const [role, setRole] = useState<Role>("student");
  const [selectedCourse, setSelectedCourse] = useState<any>(null);
  const [currentUser, setCurrentUser] = useState<FirebaseUser | null>(null);
  const [userProfile, setUserProfile] = useState<any>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  
  // Data State
  const [courses, setCourses] = useState<any[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<any[]>([]);
  const [studentHistory, setStudentHistory] = useState<any[]>([]);

  // Student Check-In State
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [studentIdInput, setStudentIdInput] = useState("");
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleCapture = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => setCapturedImage(reader.result as string);
      reader.readAsDataURL(file);
    }
  };

  // Auth Listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setCurrentUser(user);
      if (user) {
        const userDoc = await getDoc(doc(db, "users", user.uid));
        if (userDoc.exists()) {
          const profile = userDoc.data();
          setUserProfile(profile);
          setRole(profile.role);
          setView("dashboard");
        } else {
          // New user - stay on login to pick role
          setView("login");
        }
      } else {
        setUserProfile(null);
        setView("login");
      }
      setIsAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  // Data Listeners
  useEffect(() => {
    if (!currentUser || !userProfile) return;

    let unsubscribeCourses: () => void;
    let unsubscribeHistory: () => void;

    if (userProfile.role === "teacher") {
      const q = query(collection(db, "courses"), where("teacherUid", "==", currentUser.uid));
      unsubscribeCourses = subscribeToData(q, (data) => setCourses(data as any[]));
    } else {
      // For students, show all courses for now (or implement enrollment)
      const q = query(collection(db, "courses"));
      unsubscribeCourses = subscribeToData(q, (data) => setCourses(data as any[]));

      // Student History
      const historyQ = query(
        collection(db, "attendance"), 
        where("studentUid", "==", currentUser.uid),
        orderBy("timestamp", "desc")
      );
      // Note: This might need a composite index in real Firebase, 
      // but for now we'll use a simpler query if it fails.
      try {
        unsubscribeHistory = subscribeToData(historyQ, (data) => setStudentHistory(data as any[]));
      } catch (e) {
        console.warn("History query failed, might need index", e);
      }
    }

    return () => {
      unsubscribeCourses?.();
      unsubscribeHistory?.();
    };
  }, [currentUser, userProfile]);

  // Course Attendance Listener
  useEffect(() => {
    if (!selectedCourse || view !== "course-detail") return;

    const q = query(
      collection(db, "courses", selectedCourse.id, "attendance"),
      orderBy("timestamp", "desc")
    );
    const unsubscribe = subscribeToData(q, (data) => setAttendanceRecords(data as any[]));
    return () => unsubscribe();
  }, [selectedCourse, view]);

  // Stats calculation
  const stats = {
    present: attendanceRecords.filter(s => s.status === "present").length,
    late: attendanceRecords.filter(s => s.status === "late").length,
    absent: (selectedCourse?.studentsCount || 0) - attendanceRecords.filter(s => s.status === "present" || s.status === "late").length,
  };

  const handleLogin = async () => {
    setIsLoading(true);
    try {
      const provider = new GoogleAuthProvider();
      const result = await signInWithPopup(auth, provider);
      const user = result.user;

      // Check if profile exists
      const userDoc = await getDoc(doc(db, "users", user.uid));
      if (!userDoc.exists()) {
        const newProfile = {
          uid: user.uid,
          name: user.displayName || "Anonymous",
          email: user.email || "",
          role: role,
          createdAt: serverTimestamp()
        };
        await setDoc(doc(db, "users", user.uid), newProfile);
        setUserProfile(newProfile);
      } else {
        setUserProfile(userDoc.data());
      }
      setView("dashboard");
    } catch (error) {
      console.error("Login Error:", error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleLogout = async () => {
    await signOut(auth);
    setView("login");
  };

  const handleCheckIn = async () => {
    if (!currentUser || !selectedCourse) return;
    if (!studentIdInput || !capturedImage) {
      alert("กรุณากรอกรหัสนักศึกษาและถ่ายรูปก่อนนะครับ");
      return;
    }

    setIsLoading(true);
    
    navigator.geolocation.getCurrentPosition(async (position) => {
      try {
        const attendanceData = {
          courseId: selectedCourse.id,
          studentUid: currentUser.uid,
          studentName: currentUser.displayName || "Student",
          studentId: studentIdInput,
          status: "present" as const,
          location: { 
            lat: position.coords.latitude, 
            lng: position.coords.longitude 
          },
          photoUrl: capturedImage
        };

        const result = await submitAttendance(attendanceData);
        
        if (result.success) {
          await addDoc(collection(db, "courses", selectedCourse.id, "attendance"), {
            ...attendanceData,
            timestamp: serverTimestamp()
          });

          await updateDoc(doc(db, "courses", selectedCourse.id), {
            studentsCount: increment(1)
          });

          setIsSubmitted(true);
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `attendance`);
      } finally {
        setIsLoading(false);
      }
    }, (error) => {
      alert("กรุณาเปิด GPS เพื่อยืนยันว่าคุณอยู่ในห้องเรียนนะครับ");
      setIsLoading(false);
    });
  };

  const resetCheckIn = () => {
    setCapturedImage(null);
    setStudentIdInput("");
    setIsSubmitted(false);
    setIsLoading(false);
    setView("dashboard");
  };

  const fadeIn = {
    initial: { opacity: 0, y: 10 },
    animate: { opacity: 1, y: 0 },
    exit: { opacity: 0, y: -10 },
    transition: { duration: 0.4 }
  };

  const teacherCourses = [
    { id: "1", name: "UI/UX Design Concept", section: "SEC01", students: 45, time: "Mon 09:00" },
    { id: "2", name: "Web Development 1", section: "SEC02", students: 38, time: "Wed 13:00" },
  ];

  const students = [
    { id: "6501001", name: "สมชาย ใจดี", status: "present", time: "09:05" },
    { id: "6501002", name: "สมหญิง รักเรียน", status: "late", time: "09:20" },
    { id: "6501003", name: "วิชัย มานะ", status: "absent", time: "-" },
  ];

  return (
    <div className="bg-brand-sand/20 min-h-screen flex justify-center">
      {/* Mobile-First Container */}
      <main className="w-full max-w-md bg-brand-cream min-h-screen shadow-2xl relative overflow-hidden flex flex-col">
        
        <AnimatePresence mode="wait">
          {view === "login" ? (
            <motion.div 
              key="login"
              variants={fadeIn}
              initial="initial"
              animate="animate"
              exit="exit"
              className="flex-1 flex flex-col items-center justify-center p-8"
            >
              {/* ส่วนหัวของหน้าจอ (Header Section) */}
              <div className="w-24 h-24 bg-brand-sage/20 rounded-3xl flex items-center justify-center mb-6">
                <GraduationCap size={48} className="text-brand-sage" />
              </div>
              
              <h1 className="text-2xl font-bold text-brand-forest mb-2">ยินดีต้อนรับครับ</h1>
              <p className="text-gray-500 mb-8 text-center text-sm">
                เข้าสู่ระบบเพื่อเช็คชื่อเข้าเรียนวันนี้กันเถอะ!
              </p>

              {/* แบบฟอร์มการใช้งาน */}
              <div className="w-full space-y-4">
                <div className="flex p-1 bg-brand-sand/30 rounded-2xl mb-4">
                  <button 
                    onClick={() => setRole("student")}
                    className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all ${role === "student" ? "bg-white text-brand-sage shadow-sm" : "text-brand-forest/40"}`}
                  >
                    นักศึกษา
                  </button>
                  <button 
                    onClick={() => setRole("teacher")}
                    className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all ${role === "teacher" ? "bg-white text-brand-sage shadow-sm" : "text-brand-forest/40"}`}
                  >
                    อาจารย์
                  </button>
                </div>

                <div className="relative">
                  <User className="absolute left-4 top-3.5 text-gray-400" size={20} />
                  <input 
                    type="text" 
                    placeholder={role === "student" ? "รหัสนักศึกษา / อีเมล" : "ชื่อผู้ใช้ / อีเมลอาจารย์"}
                    className="w-full bg-white border border-brand-sand py-3.5 pl-12 pr-4 rounded-2xl outline-none focus:ring-2 focus:ring-brand-sage/50 transition-all"
                  />
                </div>

                <button 
                  onClick={handleLogin}
                  disabled={isLoading}
                  className="w-full btn-primary flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {isLoading ? (
                    <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    <>
                      <LogIn size={20} />
                      <span>เข้าสู่ระบบด้วย Google</span>
                    </>
                  )}
                </button>
              </div>

              {/* Footer ตกแต่งเล็กน้อยให้ดูเป็นกันเอง */}
              <div className="mt-12 text-center">
                <div className="text-xs text-gray-400">
                  ออกแบบด้วยความใส่ใจเพื่อคลาสเรียนของคุณ 🌿
                </div>
              </div>
            </motion.div>
          ) : view === "dashboard" && role === "student" ? (
            <motion.div 
              key="student-dashboard"
              variants={fadeIn}
              initial="initial"
              animate="animate"
              exit="exit"
              className="flex-1 flex flex-col"
            >
              {/* Header */}
              <header className="px-6 pt-8 pb-6 flex justify-between items-center">
                <div>
                  <h1 className="text-2xl font-serif font-bold text-brand-forest">GreenCheck</h1>
                  <p className="text-xs text-brand-forest/50 uppercase tracking-widest font-medium">Student Portal</p>
                </div>
                <div className="flex gap-3">
                  <button className="w-10 h-10 rounded-xl bg-white flex items-center justify-center text-brand-forest shadow-sm border border-brand-sand/50">
                    <Bell size={20} />
                  </button>
                  <button className="w-10 h-10 rounded-xl bg-white flex items-center justify-center text-brand-forest shadow-sm border border-brand-sand/50">
                    <Menu size={20} />
                  </button>
                </div>
              </header>

              <div className="flex-1 px-6 pb-24 space-y-6 overflow-y-auto">
                
                {/* User Profile Card */}
                <motion.div 
                  variants={fadeIn}
                  initial="initial"
                  animate="animate"
                  className="card-minimal flex items-center gap-4"
                >
                  <div className="w-16 h-16 rounded-2xl bg-brand-sage/20 flex items-center justify-center text-brand-sage overflow-hidden">
                    <img 
                      src={currentUser?.photoURL || "https://picsum.photos/seed/student/200"} 
                      alt="Student" 
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold text-brand-forest">{userProfile?.name || currentUser?.displayName}</h2>
                    <p className="text-sm text-brand-forest/60">รหัสนักศึกษา: {userProfile?.studentId || "ยังไม่ได้ระบุ"}</p>
                    <div className="mt-1 inline-flex items-center px-2 py-0.5 rounded-full bg-brand-sage/10 text-[10px] font-bold text-brand-sage uppercase tracking-wider">
                      Active Student
                    </div>
                  </div>
                </motion.div>

                {/* Current Class Status */}
                <motion.div 
                  variants={fadeIn}
                  initial="initial"
                  animate="animate"
                  transition={{ delay: 0.1 }}
                  className="bg-brand-forest rounded-3xl p-6 text-brand-cream relative overflow-hidden"
                >
                  <div className="absolute top-0 right-0 w-32 h-32 bg-brand-sage/20 rounded-full blur-3xl -mr-16 -mt-16" />
                  
                  <div className="relative z-10">
                    <div className="flex justify-between items-start mb-4">
                      <span className="text-xs uppercase tracking-widest opacity-60">Current Class</span>
                      <div className="flex items-center gap-1 text-brand-sage">
                        <div className="w-2 h-2 rounded-full bg-brand-sage animate-pulse" />
                        <span className="text-[10px] font-bold uppercase">In Progress</span>
                      </div>
                    </div>
                    
                    <h3 className="text-xl font-serif font-medium mb-1">UX/UI Design Principles</h3>
                    <p className="text-sm opacity-70 mb-6">Section 01 • Room 402</p>
                    
                    <div className="flex items-center gap-4 text-xs opacity-80">
                      <div className="flex items-center gap-1">
                        <Clock size={14} />
                        <span>09:00 - 12:00</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <MapPin size={14} />
                        <span>Building 4</span>
                      </div>
                    </div>

                    <button 
                      onClick={() => setView("student-check-in")}
                      className="mt-8 w-full bg-brand-sage text-white py-4 rounded-2xl font-bold flex items-center justify-center gap-2 hover:bg-brand-sage/90 transition-colors shadow-lg shadow-black/20"
                    >
                      <QrCode size={20} />
                      Check In Now
                    </button>
                  </div>
                </motion.div>

                {/* Quick Stats */}
                <div className="grid grid-cols-2 gap-4">
                  <motion.div 
                    variants={fadeIn}
                    initial="initial"
                    animate="animate"
                    transition={{ delay: 0.2 }}
                    className="card-minimal text-center"
                  >
                    <p className="text-xs text-brand-forest/50 uppercase tracking-wider mb-1">Attendance</p>
                    <p className="text-2xl font-serif font-bold text-brand-sage">94%</p>
                  </motion.div>
                  <motion.div 
                    variants={fadeIn}
                    initial="initial"
                    animate="animate"
                    transition={{ delay: 0.3 }}
                    className="card-minimal text-center"
                  >
                    <p className="text-xs text-brand-forest/50 uppercase tracking-wider mb-1">Late</p>
                    <p className="text-2xl font-serif font-bold text-brand-clay">2</p>
                  </motion.div>
                </div>

                {/* Recent History */}
                <div className="space-y-4">
                  <div className="flex justify-between items-center">
                    <h4 className="text-sm font-bold text-brand-forest uppercase tracking-widest">Recent History</h4>
                    <button className="text-xs text-brand-sage font-bold">View All</button>
                  </div>
                  
                  <div className="space-y-3">
                    {studentHistory.length > 0 ? studentHistory.slice(0, 3).map((item, i) => (
                      <motion.div 
                        key={item.id}
                        initial={{ opacity: 0, x: -10 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: 0.4 + (i * 0.1) }}
                        className="card-minimal flex items-center justify-between py-4"
                      >
                        <div className="flex items-center gap-3">
                          <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${item.status === 'present' ? 'bg-brand-sage/10 text-brand-sage' : 'bg-brand-clay/10 text-brand-clay'}`}>
                            {item.status === 'present' ? <CheckCircle2 size={20} /> : <Clock size={20} />}
                          </div>
                          <div>
                            <p className="text-sm font-bold text-brand-forest">
                              {courses.find(c => c.id === item.courseId)?.name || "Unknown Course"}
                            </p>
                            <p className="text-[10px] text-brand-forest/50">
                              {item.timestamp?.toDate ? item.timestamp.toDate().toLocaleDateString('th-TH') : "Just now"} • {item.timestamp?.toDate ? item.timestamp.toDate().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }) : ""}
                            </p>
                          </div>
                        </div>
                        <ChevronRight size={16} className="text-brand-forest/20" />
                      </motion.div>
                    )) : (
                      <p className="text-center text-xs text-gray-400 py-4">ยังไม่มีประวัติการเช็คชื่อ</p>
                    )}
                  </div>
                </div>
              </div>

              {/* Bottom Navigation */}
              <nav className="absolute bottom-0 left-0 right-0 bg-white/80 backdrop-blur-md border-t border-brand-sand/50 px-8 py-4 flex justify-between items-center">
                <button className="flex flex-col items-center gap-1 text-brand-sage">
                  <Calendar size={20} />
                  <span className="text-[10px] font-bold uppercase tracking-tighter">Schedule</span>
                </button>
                <button className="flex flex-col items-center gap-1 text-brand-forest/30">
                  <CheckCircle2 size={20} />
                  <span className="text-[10px] font-bold uppercase tracking-tighter">History</span>
                </button>
                <div className="relative -top-8">
                  <button 
                    onClick={() => setView("student-check-in")}
                    className="w-14 h-14 rounded-2xl bg-brand-sage text-white shadow-xl shadow-brand-sage/30 flex items-center justify-center border-4 border-brand-cream"
                  >
                    <QrCode size={24} />
                  </button>
                </div>
                <button className="flex flex-col items-center gap-1 text-brand-forest/30">
                  <User size={20} />
                  <span className="text-[10px] font-bold uppercase tracking-tighter">Profile</span>
                </button>
                <button onClick={handleLogout} className="flex flex-col items-center gap-1 text-brand-forest/30">
                  <LogOut size={20} />
                  <span className="text-[10px] font-bold uppercase tracking-tighter">Logout</span>
                </button>
              </nav>
            </motion.div>
          ) : view === "dashboard" && role === "teacher" ? (
            <motion.div 
              key="teacher-dashboard"
              variants={fadeIn}
              initial="initial"
              animate="animate"
              exit="exit"
              className="flex-1 flex flex-col pb-20 overflow-y-auto"
            >
              {/* Top Navigation */}
              <div className="flex items-center justify-between p-6 bg-white/50 backdrop-blur-md sticky top-0 z-10">
                <div>
                  <p className="text-xs text-gray-500 font-medium uppercase tracking-wider">สวัสดีครับอาจารย์</p>
                  <h2 className="text-xl font-bold text-brand-forest">คลาสเรียนของคุณ</h2>
                </div>
                <div className="flex gap-3">
                  <button className="p-2 bg-white rounded-xl shadow-sm text-brand-sage border border-brand-sand/50">
                    <Bell size={20} />
                  </button>
                  <button className="p-2 bg-white rounded-xl shadow-sm text-brand-sage border border-brand-sand/50">
                    <Settings size={20} />
                  </button>
                </div>
              </div>

              {/* Content Section */}
              <div className="px-6 space-y-6 mt-4">
                {/* สรุปภาพรวมแบบการ์ดนุ่มนวล */}
                <div className="bg-brand-sage p-6 rounded-3xl text-white shadow-lg shadow-brand-sage/20 relative overflow-hidden">
                  <div className="relative z-10">
                    <p className="text-sage-100 text-sm opacity-90">นักศึกษาทั้งหมดที่ดูแล</p>
                    <h3 className="text-3xl font-bold mt-1">83 คน</h3>
                  </div>
                  <BookOpen className="absolute -right-4 -bottom-4 w-32 h-32 text-white/10 -rotate-12" />
                </div>

                {/* รายการวิชา */}
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h4 className="font-bold text-brand-forest">วิชาที่สอน</h4>
                    <button className="text-brand-sage text-sm font-semibold flex items-center gap-1">
                      ดูทั้งหมด
                    </button>
                  </div>
                  
                  <div className="grid gap-4">
                    {courses.length > 0 ? courses.map((course) => (
                      <div key={course.id} onClick={() => { setSelectedCourse(course); setView("course-detail"); }}>
                        <CourseCard course={course} />
                      </div>
                    )) : (
                      <p className="text-center text-xs text-gray-400 py-8">ยังไม่มีวิชาที่สอน</p>
                    )}
                  </div>
                </div>
              </div>

              {/* Floating Action Button สำหรับเพิ่มวิชาใหม่ */}
              <button className="fixed bottom-8 right-8 w-16 h-16 bg-brand-clay text-white rounded-2xl shadow-xl flex items-center justify-center active:scale-90 transition-transform z-20">
                <Plus size={32} />
              </button>

              {/* Bottom Navigation for Teacher */}
              <nav className="fixed bottom-0 left-0 right-0 max-w-md mx-auto bg-white/80 backdrop-blur-md border-t border-brand-sand/50 px-8 py-4 flex justify-around items-center z-10">
                <button className="flex flex-col items-center gap-1 text-brand-sage">
                  <BookOpen size={20} />
                  <span className="text-[10px] font-bold uppercase tracking-tighter">Classes</span>
                </button>
                <button className="flex flex-col items-center gap-1 text-brand-forest/30">
                  <Users size={20} />
                  <span className="text-[10px] font-bold uppercase tracking-tighter">Students</span>
                </button>
                <button className="flex flex-col items-center gap-1 text-brand-forest/30">
                  <User size={20} />
                  <span className="text-[10px] font-bold uppercase tracking-tighter">Profile</span>
                </button>
              </nav>
            </motion.div>
          ) : view === "course-detail" ? (
            <motion.div 
              key="course-detail"
              variants={fadeIn}
              initial="initial"
              animate="animate"
              exit="exit"
              className="flex-1 flex flex-col pb-10 overflow-y-auto"
            >
              {/* Header พร้อมปุ่มย้อนกลับ */}
              <div className="p-6 flex items-center justify-between bg-white/50 backdrop-blur-md sticky top-0 z-10">
                <div className="flex items-center gap-4">
                  <button onClick={() => setView("dashboard")} className="p-2 hover:bg-brand-sand/30 rounded-full transition-colors">
                    <ArrowLeft size={24} className="text-brand-forest" />
                  </button>
                  <div>
                    <h2 className="text-lg font-bold text-brand-forest leading-none">รายงานเข้าเรียน</h2>
                    <p className="text-[10px] text-gray-500 mt-1 uppercase tracking-widest">{selectedCourse?.name || "Course Detail"}</p>
                  </div>
                </div>
                <BarChart3 className="text-brand-sage" size={24} />
              </div>

              <div className="px-6 space-y-6 mt-4">
                {/* Statistics Cards */}
                <div className="grid grid-cols-3 gap-3">
                  <div className="card-minimal !p-4 text-center border-b-4 border-b-green-500">
                    <div className="text-2xl font-black text-brand-forest">{stats.present}</div>
                    <div className="text-[10px] font-bold text-green-600 uppercase">มาเรียน</div>
                  </div>
                  <div className="card-minimal !p-4 text-center border-b-4 border-b-yellow-400">
                    <div className="text-2xl font-black text-brand-forest">{stats.late}</div>
                    <div className="text-[10px] font-bold text-yellow-600 uppercase">สาย</div>
                  </div>
                  <div className="card-minimal !p-4 text-center border-b-4 border-b-red-500">
                    <div className="text-2xl font-black text-brand-forest">{Math.max(0, stats.absent)}</div>
                    <div className="text-[10px] font-bold text-red-500 uppercase">ขาด</div>
                  </div>
                </div>

                {/* รายชื่อนักศึกษา */}
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h4 className="font-bold text-brand-forest">ข้อมูลการเช็คชื่อล่าสุด</h4>
                    <span className="text-xs font-normal text-gray-400">ทั้งหมด {attendanceRecords.length} คน</span>
                  </div>

                  <div className="bg-white rounded-[2.5rem] overflow-hidden border border-brand-sand/30 shadow-sm">
                    {attendanceRecords.length > 0 ? (
                      attendanceRecords.map((record) => (
                        <StudentRow 
                          key={record.id} 
                          student={{
                            id: record.studentId,
                            name: record.studentName,
                            status: record.status,
                            time: record.timestamp?.toDate ? record.timestamp.toDate().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }) : "กำลังบันทึก..."
                          }} 
                        />
                      ))
                    ) : (
                      <div className="p-10 text-center text-gray-400 text-sm italic">
                        ยังไม่มีข้อมูลการเช็คชื่อในขณะนี้
                      </div>
                    )}
                  </div>
                </div>

                {/* ปุ่มควบคุม */}
                <button className="w-full btn-primary py-4 rounded-3xl shadow-lg shadow-brand-sage/20 flex items-center justify-center gap-2">
                  <Camera size={20} />
                  <span>แชร์รหัสเช็คชื่อให้คลาสนี้</span>
                </button>
              </div>
            </motion.div>
          ) : view === "student-check-in" ? (
            <motion.div 
              key="student-check-in"
              variants={fadeIn}
              initial="initial"
              animate="animate"
              exit="exit"
              className="flex-1 flex flex-col overflow-y-auto"
            >
              {isSubmitted ? (
                <div className="flex-1 flex flex-col items-center justify-center p-8 text-center animate-in fade-in zoom-in duration-500">
                  <div className="w-24 h-24 bg-green-100 text-green-500 rounded-full flex items-center justify-center mb-6">
                    <CheckCircle2 size={60} />
                  </div>
                  <h2 className="text-2xl font-bold text-brand-forest">เช็คชื่อสำเร็จ!</h2>
                  <p className="text-gray-500 mt-2">บันทึกข้อมูลการเข้าเรียนของคุณเรียบร้อยแล้วครับ</p>
                  <button 
                    onClick={resetCheckIn}
                    className="mt-8 text-brand-sage font-medium flex items-center gap-2"
                  >
                    <RefreshCw size={18} /> กลับไปหน้าหลัก
                  </button>
                </div>
              ) : (
                <div className="flex-1 flex flex-col pb-10">
                  {/* Header คลีนๆ */}
                  <div className="p-8 text-center relative">
                    <button 
                      onClick={() => setView("dashboard")}
                      className="absolute left-6 top-8 p-2 hover:bg-brand-sand/30 rounded-full transition-colors"
                    >
                      <ArrowLeft size={24} className="text-brand-forest" />
                    </button>
                    <div className="w-16 h-16 bg-brand-sage text-white rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-lg shadow-brand-sage/20">
                      <GraduationCap size={32} />
                    </div>
                    <h1 className="text-xl font-bold text-brand-forest">เช็คชื่อเข้าเรียน</h1>
                    <p className="text-sm text-gray-500 italic">วิชา: UI/UX Design (SEC01)</p>
                  </div>

                  <div className="px-6 space-y-5">
                    {/* ส่วนถ่ายรูป (Camera Preview Placeholder) */}
                    <div 
                      onClick={() => !capturedImage && fileInputRef.current?.click()}
                      className={`aspect-[3/4] rounded-3xl flex flex-col items-center justify-center relative overflow-hidden transition-all border-2 ${capturedImage ? 'border-brand-sage' : 'border-dashed border-brand-sand bg-white'}`}
                    >
                      {capturedImage ? (
                        <>
                          <img src={capturedImage} alt="Captured" className="w-full h-full object-cover" />
                          <button 
                            onClick={(e) => { e.stopPropagation(); setCapturedImage(null); }}
                            className="absolute top-4 right-4 p-2 bg-red-500 text-white rounded-full shadow-lg"
                          >
                            <X size={20} />
                          </button>
                        </>
                      ) : (
                        <div className="text-center p-4">
                          <Camera size={40} className="text-brand-sage mx-auto mb-2" />
                          <p className="font-medium text-brand-forest">กดเพื่อถ่ายรูปเซลฟี่</p>
                          <p className="text-[10px] text-gray-400 mt-1 italic">กล้องจะเปิดขึ้นมาอัตโนมัติ</p>
                        </div>
                      )}
                    </div>

                    <input 
                      type="file" 
                      accept="image/*" 
                      capture="user" 
                      className="hidden" 
                      ref={fileInputRef}
                      onChange={handleCapture}
                    />

                    {/* ข้อมูลนักศึกษา */}
                    <div className="space-y-3">
                      <div className="relative">
                        <User className="absolute left-4 top-3.5 text-gray-400" size={20} />
                        <input 
                          type="text" 
                          value={studentIdInput}
                          onChange={(e) => setStudentIdInput(e.target.value)}
                          placeholder="รหัสนักศึกษาของคุณ" 
                          className="w-full bg-white border border-brand-sand py-3.5 pl-12 pr-4 rounded-2xl outline-none focus:ring-2 focus:ring-brand-sage/50 transition-all"
                        />
                      </div>
                      
                      {/* สถานะพิกัด GPS */}
                      <div className="flex items-center gap-2 px-4 py-3 bg-blue-50 rounded-2xl border border-blue-100 text-blue-600">
                        <MapPin size={18} />
                        <span className="text-xs font-medium">พิกัดของคุณจะถูกบันทึกเพื่อยืนยันว่าอยู่ในห้องเรียน</span>
                      </div>
                    </div>

                    {/* ปุ่มกดยืนยัน */}
                    <button 
                      onClick={handleCheckIn}
                      disabled={isLoading || !capturedImage || !studentIdInput}
                      className="w-full btn-primary py-4 text-lg shadow-xl shadow-brand-sage/20 flex items-center justify-center gap-3 disabled:bg-gray-300 disabled:shadow-none"
                    >
                      {isLoading ? (
                        <div className="w-6 h-6 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      ) : (
                        <>
                          <CheckCircle2 size={24} />
                          <span>ส่งข้อมูลเข้าเรียน</span>
                        </>
                      )}
                    </button>

                    <p className="text-[10px] text-center text-gray-400 px-4 leading-relaxed">
                      * ระบบจะบันทึกรูปภาพ เวลา และตำแหน่งพิกัดของคุณ <br /> 
                      เพื่อใช้เป็นหลักฐานการเข้าเรียนในสัปดาห์นี้
                    </p>
                  </div>
                </div>
              )}
            </motion.div>
          ) : null}
        </AnimatePresence>

      </main>
    </div>
  );
}
