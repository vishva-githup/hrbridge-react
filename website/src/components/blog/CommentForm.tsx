// "Leave a Comment" form (same fields as WordPress). For now it only shows a message;
// connect it to your API later (see the console.log line).
import { useState } from 'react'

export default function CommentForm() {
  const [sent, setSent] = useState(false)

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    console.log('Comment (send to your API):', Object.fromEntries(new FormData(e.currentTarget)))
    setSent(true)
  }

  return (
    <section className="comment">
      <h3>Leave a Comment</h3>
      {sent ? <p className="form-success">Thanks! Your comment is awaiting moderation.</p> : (
        <form onSubmit={submit}>
          <p className="comment-note">Your email address will not be published. Required fields are marked <span>*</span></p>
          <textarea name="comment" placeholder="Type here" rows={6} required />
          <div className="comment-row">
            <input name="name" placeholder="Name*" required />
            <input name="email" type="email" placeholder="Email*" required />
            <input name="website" placeholder="Website" />
          </div>
          <label className="comment-check"><input type="checkbox" name="save" /> Save my name, email, and website in this browser for the next time I comment.</label>
          <button type="submit" className="comment-btn">Post Comment</button>
        </form>
      )}
    </section>
  )
}
