import amqp from "amqplib";
import nodemailer from "nodemailer";
import dotenv from "dotenv";
dotenv.config();
let channel = null;
const QUEUE_NAME = "email_queue";

const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS,
  },
});

export async function connectRabbitMQ() {
  try {
    if (channel) return;
    console.log("🔌 Connecting to RabbitMQ...");
    const connection = await amqp.connect(process.env.RABBITMQ_URL);
    channel = await connection.createChannel();
    await channel.assertQueue(QUEUE_NAME, { durable: true });

    console.log("✅ RabbitMQ connected and queue created");

    connection.on("close", () => {
      console.error("❌ RabbitMQ connection closed. Reconnecting...");
      channel = null;
      setTimeout(connectRabbitMQ, 5000);
    });

    await consumeEmails();
  } catch (error) {
    console.error("❌ RabbitMQ connection error:", error);
    throw error;
  }
}

export default async function publishEmail(emailData) {
  if (!channel) {
    throw new Error("RabbitMQ channel not initialized");
  }

  const message = JSON.stringify(emailData);
  channel.sendToQueue(QUEUE_NAME, Buffer.from(message), { persistent: true });
  console.log("📨 Email queued:", emailData.to);
}

async function consumeEmails() {
  if (!channel) return;

  channel.consume(QUEUE_NAME, async (msg) => {
    if (msg) {
      try {
        const emailData = JSON.parse(msg.content.toString());

        // Get retry count from message headers (default to 0)
        const retryCount = msg.properties.headers?.["x-retry-count"] || 0;

        await transporter.sendMail({
          from: process.env.EMAIL_USER || "noreply@example.com",
          to: emailData.to,
          subject: emailData.subject,
          html: emailData.html,
        });

        console.log("✅ Email sent to:", emailData.to);
        channel.ack(msg);
      } catch (error) {
        console.error("⚠️ Error sending email:", error);

        // Get current retry count
        const retryCount = msg.properties.headers?.["x-retry-count"] || 0;

        if (retryCount < 2) {
          // 0, 1, 2 = 3 total attempts
          // Requeue with incremented retry count
          console.log(
            `🔄 Retry attempt ${retryCount + 1}/3 for:`,
            msg.content.toString()
          );

          channel.nack(msg, false, false); // Don't requeue to original queue

          // Republish with retry count
          channel.sendToQueue(QUEUE_NAME, msg.content, {
            persistent: true,
            headers: {
              "x-retry-count": retryCount + 1,
            },
          });
        } else {
          // Max retries reached, log and discard
          console.error(
            `❌ Max retries (3) reached for email. Discarding message:`,
            {
              to: JSON.parse(msg.content.toString()).to,
              error: error.message,
            }
          );

          channel.ack(msg); // Acknowledge to remove from queue

          // Optional: Store failed email in database for manual review
          // await saveFailedEmail(msg.content.toString(), error.message);
        }
      }
    }
  });
}
