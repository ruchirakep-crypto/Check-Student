/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from "react";
import { Users, Clock, ChevronRight } from "lucide-react";

interface CourseProps {
  course: {
    name: string;
    section: string;
    students: number;
    time: string;
  };
  key?: React.Key;
}

export default function CourseCard({ course }: CourseProps) {
  return (
    <div className="card-minimal flex items-center justify-between group cursor-pointer hover:border-brand-sage/50 transition-colors">
      <div className="flex gap-4 items-center">
        <div className="w-14 h-14 bg-brand-cream rounded-2xl flex items-center justify-center text-brand-sage group-hover:bg-brand-sage group-hover:text-white transition-colors">
          <Users size={24} />
        </div>
        <div>
          <h5 className="font-bold text-brand-forest leading-tight">{course.name}</h5>
          <div className="flex items-center gap-3 mt-1 text-xs text-gray-500">
            <span className="bg-brand-sand/40 px-2 py-0.5 rounded-full">{course.section}</span>
            <span className="flex items-center gap-1">
              <Clock size={12} /> {course.time}
            </span>
          </div>
        </div>
      </div>
      <ChevronRight size={20} className="text-brand-sand group-hover:text-brand-sage transition-colors" />
    </div>
  );
}
