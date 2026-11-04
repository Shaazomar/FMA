"use server";
import { z } from "zod";
import { action } from "@/lib/forms/action";
import { checkbox, email, id, optionalDate, optionalText, text } from "@/lib/forms/fields";
import * as service from "./service";

const profile = z.object({
  dateOfBirth: optionalDate,
  nationality: optionalText(80),
  addressLine: optionalText(200),
  city: optionalText(100),
  postcode: optionalText(20),
  country: optionalText(100),
  institution: optionalText(160),
  courseOfStudy: optionalText(160),
  studentNumber: optionalText(40),
  emergencyName: optionalText(120),
  emergencyPhone: optionalText(40),
  emergencyRelation: optionalText(60),
});

export const createStudent = action({ schema: profile.extend({ name: text(120), email, phone: optionalText(40) }), permission: "students.write" }, async (input, actor) => {
  const student = await service.createStudent(actor, input);
  return { redirect: `/bo/students/${student.id}` };
});

// Permission is checked in the service: students may edit themselves.
export const updateStudent = action({ schema: profile.extend({ id, name: text(120), phone: optionalText(40), whatsappOptIn: checkbox }) }, async ({ id: studentId, ...input }, actor) => {
  await service.updateStudent(actor, studentId, input);
  return "Profile saved.";
});
