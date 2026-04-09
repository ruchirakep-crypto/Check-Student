/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { db, handleFirestoreError, OperationType } from "@/src/lib/firebase";
import { 
  collection, 
  addDoc, 
  serverTimestamp, 
  query, 
  where, 
  getDocs,
  orderBy,
  Timestamp
} from "firebase/firestore";

export interface AttendanceData {
  courseId: string;
  studentUid: string;
  studentId: string;
  studentName: string;
  photoUrl: string;
  location: { lat: number; lng: number };
  status: "present" | "late" | "absent";
  timestamp?: Timestamp;
}

/**
 * บันทึกการเช็คชื่อเข้าเรียน
 */
export const submitAttendance = async (data: Omit<AttendanceData, 'timestamp'>) => {
  try {
    const docRef = await addDoc(collection(db, "attendance"), {
      ...data,
      timestamp: serverTimestamp(),
    });
    return { success: true, id: docRef.id };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, "attendance");
    return { success: false, error };
  }
};

/**
 * ดึงข้อมูลการเช็คชื่อของวิชานั้นๆ
 */
export const getAttendanceList = async (courseId: string) => {
  try {
    const q = query(
      collection(db, "attendance"), 
      where("courseId", "==", courseId),
      orderBy("timestamp", "desc")
    );
    const querySnapshot = await getDocs(q);
    return querySnapshot.docs.map(doc => ({ 
      id: doc.id, 
      ...doc.data() 
    })) as (AttendanceData & { id: string })[];
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `attendance?courseId=${courseId}`);
    return [];
  }
};
