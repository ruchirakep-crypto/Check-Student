/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from "react";

interface StudentProps {
  student: {
    id: string;
    name: string;
    status: string; // 'present', 'late', 'absent'
    time: string;
  };
  key?: React.Key;
}

export default function StudentRow({ student }: StudentProps) {
  // กำหนดสีตามสถานะ
  const getStatusInfo = (status: string) => {
    switch (status) {
      case "present":
        return { color: "bg-green-500", text: "มาเรียน", textColor: "text-green-600" };
      case "late":
        return { color: "bg-yellow-400", text: "สาย", textColor: "text-yellow-600" };
      case "absent":
        return { color: "bg-red-500", text: "ขาดเรียน", textColor: "text-red-500" };
      default:
        return { color: "bg-gray-300", text: "ไม่ระบุ", textColor: "text-gray-400" };
    }
  };

  const statusInfo = getStatusInfo(student.status);

  return (
    <div className="flex items-center justify-between p-4 border-b border-brand-cream last:border-0">
      <div className="flex items-center gap-3">
        {/* จุดสีสถานะ */}
        <div className={`w-2 h-2 rounded-full ${statusInfo.color}`} />
        <div>
          <p className="font-bold text-sm text-brand-forest leading-tight">{student.name}</p>
          <p className="text-[11px] text-gray-400 uppercase tracking-tighter">รหัส: {student.id}</p>
        </div>
      </div>
      <div className="text-right">
        <p className={`text-[12px] font-bold ${statusInfo.textColor}`}>
          {statusInfo.text}
        </p>
        <p className="text-[10px] text-gray-400 italic">
          {student.time !== "-" ? `เข้าเมื่อ ${student.time}` : "ไม่มีข้อมูล"}
        </p>
      </div>
    </div>
  );
}
