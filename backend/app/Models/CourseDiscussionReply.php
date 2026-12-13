<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Balasan pada sebuah topik diskusi kursus. */
class CourseDiscussionReply extends Model
{
    protected $fillable = ['body'];

    public function discussion(): BelongsTo
    {
        return $this->belongsTo(CourseDiscussion::class, 'course_discussion_id');
    }

    public function parentReply(): BelongsTo
    {
        return $this->belongsTo(self::class, 'parent_reply_id');
    }

    public function replies(): HasMany
    {
        return $this->hasMany(self::class, 'parent_reply_id')->orderBy('id');
    }

    public function likes(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'course_discussion_reply_likes')->withTimestamps();
    }

    public function author(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id')->withTrashed();
    }
}
